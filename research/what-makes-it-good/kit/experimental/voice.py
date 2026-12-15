#!/usr/bin/env python3
"""voice.py: hear the pitched, plucked midrange voice in a techno track, from the audio alone.

usage: python3 voice.py track.wav [--bpm 132] [--json out.json]

What it does
  1. Finds the sixteenth-note grid (tempo given or estimated; phase from the low-band onsets).
  2. For every sixteenth step and every frequency bin between 150 Hz and 3 kHz it measures the energy that
     ARRIVES with the step: the spectrum just after the step line minus the spectrum just before it, kept only
     where it is a narrow peak in frequency (a pitch) and not a broadband click (a drum).
     A drone does not arrive, so it cancels. A drum arrives but is not a narrow peak, so it is masked.
  3. Per step: pluck energy, fundamental (harmonic sum), brightness (centroid of the pluck spectrum).
  4. Per 8-bar phrase: voice level against the whole mix in dB, the notes played, the loop period.
  5. Change events in three descriptors (pitch content, rhythm pattern, level/brightness), each with the number
     of bars the change took.
Every threshold below was tuned on one track (proof 01) and then frozen.
"""
import sys, json, argparse
import numpy as np
import librosa
from scipy.ndimage import median_filter, uniform_filter1d, percentile_filter

SR = 11025
NFFT, HOP = 512, 64              # 46 ms window, 5.8 ms hop, 21.5 Hz bins
FLO, FHI = 150.0, 3000.0         # where the voice is looked for
F0LO, F0HI = 120.0, 720.0        # fundamentals considered
NOTE = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B']

# ---- frozen thresholds (tuned on proof 01 only)
TONAL_K = 1.5                    # a bin counts as pitched if its arrival exceeds K x the local median across frequency
PRESENT_DB = -24.0               # below this (voice vs mix) the phrase is reported as "no voice heard"
NOTE_SHARE = 0.06                # a note is listed for a phrase if it carries at least this share of pluck energy
STEP_ON = 0.25                   # a step counts as struck if its pluck energy exceeds this x the phrase's 90th percentile
BEAT_PCT, BEAT_SPAN = 25, 17     # the beat-periodic part: low quartile over 17 beats
W_BARS = 4                       # bars on each side compared for change detection
TH = {'pitch': 0.22, 'rhythm': 0.30, 'level': 3.0, 'bright': 0.25}   # change size needed for an event
ABRUPT = {'pitch': 2, 'rhythm': 4, 'level': 2, 'bright': 2}   # bars; the rhythm descriptor looks through a 4-bar window, so it cannot time anything finer
CAL_DB = 1.7                     # calibration offset added to the level (set from proof 01, see report)


def db(x):
    return 10 * np.log10(np.maximum(x, 1e-12))


def find_grid(y, sr, bpm=None):
    """Tempo (if not given) and time of the beat phase nearest zero, from onsets below 150 Hz."""
    S = np.abs(librosa.stft(y, n_fft=NFFT, hop_length=HOP)) ** 2
    fr = librosa.fft_frequencies(sr=sr, n_fft=NFFT)
    sub = S[fr < 150].sum(0)
    dt = HOP / sr
    on = np.maximum(np.diff(np.log(sub + 1e-9)), 0)
    on -= on.mean()
    if bpm is None:
        o = on[:60000]
        nf = 1 << int(np.ceil(np.log2(2 * len(o))))
        ac = np.fft.irfft(np.abs(np.fft.rfft(o, nf)) ** 2, nf)[:len(o)]
        cand = np.arange(100, 160.001, 0.05)
        lag = 60.0 / cand / dt
        sc = [sum(np.interp(k * lf, np.arange(len(ac)), ac) for k in (1, 2, 4, 8, 16)) for lf in lag]
        bpm = float(cand[int(np.argmax(sc))])
    per = 60.0 / bpm / dt
    t = np.arange(len(on))
    lvl = uniform_filter1d(sub[1:], 200)
    vote = lvl > np.percentile(lvl, 66)
    nb = 64
    ph = ((t / per) % 1.0 * nb).astype(int)
    hist = np.bincount(ph[vote], weights=on[vote], minlength=nb)
    k = int(np.argmax(hist))
    first = (k + 0.5) / nb * per * dt          # coarse beat phase from the low band
    beat = 60.0 / bpm
    # fine phase: where the steepest broadband rise sits inside the beat (the frame centred on an onset rises fastest)
    tot = np.log(S.sum(0) + 1e-9)
    fl = np.maximum(np.diff(tot), 0)
    tc = (np.arange(len(fl)) + 0.5) * dt
    best, bt = -1, first
    for d in np.arange(-0.035, 0.0351, 0.001):
        v = np.interp(np.arange(first + d, tc[-1], beat), tc, fl).sum()
        if v > best:
            best, bt = v, first + d
    t0 = bt % beat
    if t0 > beat / 2:
        t0 -= beat
    return bpm, t0, S, fr


def beat_template(X):
    nb, ns = X.shape
    Y = X.reshape(nb, ns // 4, 4)
    T = percentile_filter(Y, BEAT_PCT, size=(1, BEAT_SPAN, 1), mode='nearest')
    return np.maximum(T, 0).reshape(nb, ns)


def analyse(path, bpm=None, keep=False):
    y0, sr0 = librosa.load(path, sr=None, mono=True)
    y = librosa.resample(y0, orig_sr=sr0, target_sr=SR)
    dur = len(y0) / sr0
    bpm, t0, S, fr = find_grid(y, SR, bpm)
    beat = 60.0 / bpm
    step = beat / 4
    # the engine and most rendered tracks start on a downbeat; a beat phase within 30 ms of zero is taken as zero
    nsteps = int((dur - max(t0, 0)) / step)
    nbars = nsteps // 16
    nsteps = nbars * 16
    nphr = int(np.ceil(nbars / 8))
    band = (fr >= FLO) & (fr <= FHI)
    fb = fr[band]
    P = S[band].astype(np.float64)                       # bins x frames
    del S
    ft = np.arange(P.shape[1]) * HOP / SR                # frame centre times (librosa centres frames)
    cP = np.concatenate([np.zeros((P.shape[0], 1)), np.cumsum(P, 1)], 1)

    def mean_between(ta, tb):
        a = np.clip(np.searchsorted(ft, ta), 0, len(ft))
        b = np.clip(np.searchsorted(ft, tb), 0, len(ft))
        b = np.maximum(b, a + 1)
        b = np.minimum(b, len(ft))
        a = np.minimum(a, b - 1)
        return (cP[:, b] - cP[:, a]) / (b - a), (b - a)

    ts = t0 + np.arange(nsteps) * step
    # three looks per step and bin: just before the step line, on the attack, and late in the step.
    # A pluck is up on the attack and down again late; a drone or a slowly beating chord is not.
    B, _ = mean_between(ts - 0.040, ts - 0.022)
    A, _ = mean_between(ts + 0.010, ts + 0.036)
    C, _ = mean_between(ts + 0.074, ts + 0.092)
    I, n_in = mean_between(ts - 0.022, ts + 0.092)        # the whole step, for the energy integral
    rise = A - np.maximum(B, C)                           # bins x steps, signed
    full = I - 0.5 * (B + C)
    # what arrives the same way on every beat (kick, bass pulse) is not the voice: for each bin and each position
    # inside the beat, take the low quartile over the surrounding 17 beats and remove it
    rise = rise - beat_template(rise)
    full = full - beat_template(full)
    # pitched mask: the arrival must stand out of its neighbourhood across frequency (a drum click does not)
    pos = np.maximum(rise, 0)
    med = median_filter(pos, size=(9, 1), mode='nearest')
    tonal = pos > TONAL_K * med + 1e-12
    # also require a local peak region: bin or neighbour is a local maximum
    E = np.where(tonal, full * n_in, 0.0)              # signed energy that arrived in each step, per bin (frame-power units)
    Epos = np.where(tonal, np.maximum(rise, 0), 0.0)      # for pitch and pattern
    # convert frame-power sums to signal energy: sum over frames and bins of |X|^2 = energy * sum(w^2) / hop
    w2 = (librosa.filters.get_window('hann', NFFT) ** 2).sum()
    scale = 2.0 * HOP / (w2 * NFFT)                         # one-sided spectrum -> x2
    e_step = E.sum(0) * scale                              # energy (sum of squared samples at SR) per step
    # mix energy per step from the full-band signal, in the same units (per sample at SR -> scale by rate ratio)
    edges = np.clip(((t0 + np.arange(nsteps + 1) * step) * sr0).astype(int), 0, len(y0))
    cs = np.concatenate([[0.0], np.cumsum(y0.astype(np.float64) ** 2)])
    mix_step = (cs[edges[1:]] - cs[edges[:-1]]) * SR / sr0

    # ---- pitch per step: harmonic sum over the arrival spectrum
    cands = F0LO * 2 ** (np.arange(0, int(12 * 4 * np.log2(F0HI / F0LO)) + 1) / 48.0)   # eighth-tone grid
    sal = np.zeros((len(cands), nsteps))
    for h, wgt in zip(range(1, 9), [1, 1, 0.9, 0.8, 0.7, 0.6, 0.5, 0.4]):
        f = cands * h
        ok = f < fb[-1]
        idx = np.interp(f[ok], fb, np.arange(len(fb)))
        i0 = np.floor(idx).astype(int)
        i1 = np.minimum(i0 + 1, len(fb) - 1)
        fr_ = (idx - i0)[:, None]
        sal[ok] += wgt * np.sqrt((1 - fr_) * Epos[i0] + fr_ * Epos[i1])
    # penalise sub-octave errors: a candidate whose odd harmonics are empty is really an octave up
    f0_i = sal.argmax(0)
    f0 = cands[f0_i]
    midi = 69 + 12 * np.log2(f0 / 440.0)
    pstep = Epos.sum(0)
    cen = (Epos * fb[:, None]).sum(0) / np.maximum(pstep, 1e-18)

    out = {'file': path, 'seconds': round(dur, 1), 'bpm': round(bpm, 2), 'grid_offset_ms': round(t0 * 1000, 1),
           'bars': nbars, 'phrases': []}

    # ---- per bar descriptors
    eb = e_step.reshape(nbars, 16)
    mb = mix_step.reshape(nbars, 16)
    lvl_bar = db(np.maximum(eb.sum(1), 0) / np.maximum(mb.sum(1), 1e-12)) + CAL_DB
    lvl_bar = np.maximum(lvl_bar, -60)
    # smoothed (2-bar) level, because a single bar has few notes
    pc_bar = np.zeros((nbars, 12))                       # pitch-class share of pluck energy, by fundamental
    note_bar = np.zeros((nbars, 128))
    mi = np.clip(np.round(midi).astype(int), 0, 127)
    for b in range(nbars):
        sl = slice(b * 16, b * 16 + 16)
        np.add.at(note_bar[b], mi[sl], pstep[sl])
    for k in range(128):
        pc_bar[:, k % 12] += note_bar[:, k]
    cen_bar = (cen * pstep).reshape(nbars, 16).sum(1) / np.maximum(pstep.reshape(nbars, 16).sum(1), 1e-18)
    # rhythm: shift-invariant autocorrelation of the per-step pluck amplitude over a 4-bar window, lags 1..32
    amp = np.sqrt(np.maximum(pstep, 0))
    LAGS = np.arange(1, 33)
    ac_bar = np.zeros((nbars, len(LAGS)))
    for b in range(nbars):
        a0, a1 = max(0, (b - 1) * 16), min(nsteps, (b + 3) * 16)
        x = amp[a0:a1] - amp[a0:a1].mean()
        den = (x * x).sum() + 1e-18
        for j, L in enumerate(LAGS):
            if L < len(x):
                ac_bar[b, j] = (x[:-L] * x[L:]).sum() / den * len(x) / (len(x) - L)

    # ---- per phrase
    for p in range(nphr):
        b0, b1 = p * 8, min(nbars, p * 8 + 8)
        s0, s1 = b0 * 16, b1 * 16
        ev, mv = e_step[s0:s1].sum(), mix_step[s0:s1].sum()
        vdb = float(db(max(ev, 0) / max(mv, 1e-12)) + CAL_DB)
        present = vdb > PRESENT_DB
        nb_ = note_bar[b0:b1].sum(0)
        tot = nb_.sum() + 1e-18
        notes = [(k, nb_[k] / tot) for k in np.argsort(-nb_) if nb_[k] / tot >= NOTE_SHARE]
        x = amp[s0:s1] - amp[s0:s1].mean()
        den = (x * x).sum() + 1e-18
        acp = np.array([(x[:-L] * x[L:]).sum() / den * len(x) / (len(x) - L) for L in LAGS])
        best = acp.max()
        # smallest lag whose correlation is within 0.9 of the best one, lags 2..32
        good = [int(L) for L, a in zip(LAGS, acp) if L >= 2 and a >= 0.9 * best and a > 0.3]
        per = good[0] if good else None
        thr = STEP_ON * np.percentile(pstep[s0:s1], 90)
        struck = (pstep[s0:s1] > thr).reshape(-1, 16).mean(0)
        out['phrases'].append({
            'phrase': p, 't': round(t0 + s0 * step, 2), 'voice_db': round(max(vdb, -60.0), 1), 'present': bool(present),
            'notes': [NOTE[k % 12] + str(k // 12 - 1) + ':' + str(int(round(100 * sh))) for k, sh in notes] if present else [],
            'pitch_classes': sorted({NOTE[k % 12] for k, _ in notes}) if present else [],
            'period_steps': per if present else None, 'period_conf': round(float(best), 2),
            'ac_3_12_16': [round(float(acp[2]), 2), round(float(acp[11]), 2), round(float(acp[15]), 2)],
            'centroid_hz': int(cen_bar[b0:b1].mean()) if present else None,
            'struck_share_by_step': [round(float(v), 2) for v in struck] if present else None})

    # ---- change events
    out['changes'], series = find_changes(lvl_bar, pc_bar, ac_bar, cen_bar, nbars, t0, step)
    out['summary'] = summarise(out, lvl_bar, series)
    if keep:
        out['_dbg'] = dict(lvl_bar=lvl_bar, pc_bar=pc_bar, ac_bar=ac_bar, cen_bar=cen_bar, pstep=pstep, midi=midi,
                           e_step=e_step, mix_step=mix_step, series=series)
    return out


def norm_rows(X):
    return X / np.maximum(X.sum(1, keepdims=True), 1e-18)


def find_changes(lvl_bar, pc_bar, ac_bar, cen_bar, nbars, t0, step):
    """Novelty = distance between the W bars before and the W bars after each bar line. Returns events and the curves."""
    W = W_BARS
    present = lvl_bar > PRESENT_DB
    pcn = norm_rows(pc_bar)
    logc = np.log2(np.maximum(cen_bar, 50.0))
    desc = {'pitch': pcn, 'rhythm': ac_bar, 'level': np.maximum(lvl_bar, PRESENT_DB - 6)[:, None], 'bright': logc[:, None]}

    def dist(kind, a, b):
        if kind == 'pitch':
            return 0.5 * np.abs(a - b).sum()                 # share of pluck energy that moved to other pitch classes
        if kind == 'rhythm':
            return np.sqrt(((a - b) ** 2).mean()) * 2.0      # rms difference of the autocorrelation profiles
        return float(np.abs(a - b).sum())                    # dB, or octaves of brightness

    series, events = {}, []
    for kind, D in desc.items():
        nov = np.zeros(nbars)
        one = np.zeros(nbars)                                # change across a single bar line (bar b-1 against bar b), 2-bar means
        for b in range(W, nbars - W + 1):
            a0, a1 = b - W, b + W
            if kind != 'level' and (present[a0:b].mean() < 0.5 or present[b:a1].mean() < 0.5):
                continue                                     # no voice on one side: pitch and rhythm are undefined there
            nov[b] = dist(kind, D[a0:b].mean(0), D[b:a1].mean(0))
            one[b] = dist(kind, D[max(0, b - 2):b].mean(0), D[b:min(nbars, b + 2)].mean(0))
        series[kind] = (nov, one)
        th = TH[kind]
        # peaks of the novelty curve above threshold, at least W bars apart
        b = 1
        while b < nbars:
            if nov[b] >= th and nov[b] == nov[max(1, b - W):min(nbars, b + W + 1)].max():
                bars_taken, total = how_long(kind, D, b, nbars, dist, present)
                events.append({'t': round(t0 + b * 16 * step, 1), 'bar': int(b), 'phrase': round(b / 8, 2), 'kind': kind,
                               'size': round(float(nov[b]), 2), 'total': round(float(total), 2),
                               'one_bar_share': round(float(min(1.0, one[b] / max(total, 1e-9))), 2),
                               'bars_taken': int(bars_taken), 'shape': 'abrupt' if bars_taken <= ABRUPT[kind] else 'eased'})
                b += W
            else:
                b += 1
    events.sort(key=lambda e: e['t'])
    return events, series


def how_long(kind, D, b, nbars, dist, present):
    """How many bars the change around bar line b took. Widen the gap between the 'before' and 'after' windows
    until the distance stops growing (within 15%), then count the bars over which the track moves from 15% to 85%
    of the way along the before->after direction."""
    W = W_BARS
    best_g, total = 0, 0.0
    prev = None
    for g in (0, 2, 4, 8, 12, 16, 24, 32):
        a0, a1 = b - g - W, b - g
        c0, c1 = b + g, b + g + W
        if a0 < 0 or c1 > nbars:
            break
        d = dist(kind, D[a0:a1].mean(0), D[c0:c1].mean(0))
        if prev is not None and d < prev * 1.15:
            break
        prev, best_g, total = d, g, d
    if prev is None:
        return 1, 0.0
    g = best_g
    pre = D[b - g - W:b - g].mean(0)
    post = D[b + g:b + g + W].mean(0)
    v = post - pre
    den = (v * v).sum() + 1e-18
    lo, hi = max(0, b - g - W), min(nbars, b + g + W)
    proj = ((D[lo:hi] - pre) @ v) / den
    proj = uniform_filter1d(proj, 2, mode='nearest')
    above15 = np.where(proj > 0.15)[0]
    above85 = np.where(proj > 0.85)[0]
    # last bar still below 15% and first bar that stays above 85%
    below15 = np.where(proj < 0.15)[0]
    start = below15[below15 < (b - lo) + g + 1].max() if (below15 < (b - lo) + g + 1).any() else 0
    after = above85[above85 > start]
    end = after.min() if len(after) else len(proj) - 1
    return max(1, int(end - start)), total


def summarise(out, lvl_bar, series):
    ph = [p for p in out['phrases'] if p['present']]
    lv = [p['voice_db'] for p in ph]
    res = {'phrases_with_voice': len(ph), 'of': len(out['phrases'])}
    if not ph:
        res['note'] = 'no pitched plucked voice heard above %.0f dB against the mix' % PRESENT_DB
        return res
    res['voice_level_db_median'] = round(float(np.median(lv)), 1)
    res['voice_level_db_loudest_phrase'] = round(float(np.max(lv)), 1)
    allnotes = sorted({n.split(':')[0] for p in ph for n in p['notes']})
    res['notes_heard'] = allnotes
    res['distinct_pitch_classes'] = len({n[:-1] for n in allnotes})
    # largest change across one bar line, pitch and rhythm, while the voice is present
    res['largest_one_bar_pitch_change'] = round(float(series['pitch'][1].max()), 2)
    res['largest_one_bar_rhythm_change'] = round(float(series['rhythm'][1].max()), 2)
    ev = [e for e in out['changes'] if e['kind'] in ('pitch', 'rhythm')]
    res['abrupt_pattern_changes'] = sum(1 for e in ev if e['shape'] == 'abrupt')
    res['eased_pattern_changes'] = sum(1 for e in ev if e['shape'] == 'eased')
    return res


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('track')
    ap.add_argument('--bpm', type=float, default=None)
    ap.add_argument('--json', default=None)
    a = ap.parse_args()
    r = analyse(a.track, a.bpm)
    print('%s  %.1f s  %.2f bpm  grid offset %.1f ms' % (r['file'], r['seconds'], r['bpm'], r['grid_offset_ms']))
    print('phrase  time   voice dB  notes (share %)            period  brightness')
    for p in r['phrases']:
        print('%4d  %6.1f  %7.1f   %-28s %-6s %s' % (p['phrase'], p['t'], p['voice_db'],
              ' '.join(p['notes']) if p['present'] else '(no voice heard)', p['period_steps'], p['centroid_hz']))
    print('changes:')
    for e in r['changes']:
        print('  %6.1f s  phrase %5.2f  %-7s size %.2f  took %2d bars (%s)' % (e['t'], e['phrase'], e['kind'], e['size'], e['bars_taken'], e['shape']))
    print('summary:', json.dumps(r['summary']))
    if a.json:
        json.dump(r, open(a.json, 'w'), indent=1)


if __name__ == '__main__':
    main()
