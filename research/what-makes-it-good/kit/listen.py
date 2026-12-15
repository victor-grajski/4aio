#!/usr/bin/env python3
"""listen.py: what a program can hear in a techno track without ears. numpy + ffmpeg only.

usage: python3 listen.py track.(wav|mp3) [--bpm 132] [--name label] [--json out.json] [--npz out.npz]

It finds the beat, cuts the track into bars and sixteenths, and reports five things:
  1. sameness and change: how different a bar is from the bar 1, 2, 4 ... 64 bars later
  2. sudden changes: the biggest bar-to-bar jumps, when they happen and in which part of the spectrum
  3. low end: kick fundamental, the shape of the sub inside one beat, mono, how steady it is
  4. the pitched voice in the middle: how many notes, how much it moves, how loud it sits, when its pattern switches
  5. entries and exits: how fast each of five bands rises and falls
Written by the "what makes it good" research thread. Every number is a measurement, not a judgment.
"""
import sys, json, subprocess
import numpy as np

SR = 44100
WIN, HOP = 4096, 512
NB = 24                                   # log-spaced bands 30 Hz .. 16 kHz
EDGES = np.geomspace(30, 16000, NB + 1)
GROUPS = [('sub <110', 0, 110), ('low 110-350', 110, 350), ('mid 350-1.4k', 350, 1400),
          ('high 1.4-5k', 1400, 5000), ('air >5k', 5000, 22050)]   # same five bands as verify.js
LAGS = [1, 2, 3, 4, 8, 16, 32, 64]


def read(path, sr=SR):
    cmd = ['ffmpeg', '-hide_banner', '-loglevel', 'error', '-i', path, '-ac', '2', '-ar', str(sr), '-f', 'f32le', '-']
    x = np.frombuffer(subprocess.run(cmd, capture_output=True, check=True).stdout, np.float32).reshape(-1, 2)
    return x[:, 0].astype(np.float64), x[:, 1].astype(np.float64)


def frames_power(m, win, hop, sr, mats, chunk=1500):
    """Short-time power spectrum, reduced on the fly by each matrix in mats (bins x k). Returns list of arrays."""
    n = 1 + (len(m) - win) // hop
    w = np.hanning(win)
    view = np.lib.stride_tricks.sliding_window_view(m, win)[::hop]
    outs = [np.zeros((n, M.shape[1]), np.float32) for M in mats]
    for a in range(0, n, chunk):
        P = np.abs(np.fft.rfft(view[a:a + chunk] * w, axis=1)) ** 2
        for o, M in zip(outs, mats):
            o[a:a + chunk] = P @ M
    return outs


def band_matrix(edges_lo_hi, win, sr):
    fr = np.fft.rfftfreq(win, 1 / sr)
    M = np.zeros((len(fr), len(edges_lo_hi)))
    for k, (lo, hi) in enumerate(edges_lo_hi):
        M[(fr >= lo) & (fr < hi), k] = 1
    return M


def find_tempo(sub_env, dt, bpm=None):
    """sub_env: energy below 150 Hz per frame. Returns bpm and the time of the first beat."""
    on = np.maximum(np.diff(np.log(sub_env + 1e-9)), 0)
    on -= on.mean()
    if bpm is None:
        o = on[:60000]; nf = 1 << int(np.ceil(np.log2(2 * len(o))))
        ac = np.fft.irfft(np.abs(np.fft.rfft(o, nf)) ** 2, nf)[:len(o)]
        cand = np.arange(100, 160.001, 0.05)
        lag = 60.0 / cand / dt
        sc = [sum(np.interp(k * lf, np.arange(len(ac)), ac) for k in (1, 2, 4, 8, 16)) for lf in lag]
        bpm = float(cand[int(np.argmax(sc))])
    per = 60.0 / bpm / dt
    # phase: fold the onset curve on the beat. Only the loudest third of the track votes (where the kick is in).
    t = np.arange(len(on))
    lvl = np.convolve(sub_env[1:], np.ones(200) / 200, 'same')
    vote = lvl > np.percentile(lvl, 66)
    nb = 64
    ph = ((t / per) % 1.0 * nb).astype(int)
    hist = np.bincount(ph[vote], weights=on[vote], minlength=nb)
    k = int(np.argmax(hist))
    # refine with a parabola around the peak
    a, b, c = hist[(k - 1) % nb], hist[k], hist[(k + 1) % nb]
    off = 0.5 * (a - c) / (a - 2 * b + c) if (a - 2 * b + c) != 0 else 0.0
    first = ((k + 0.5 + off) / nb) * per * dt
    return bpm, float(first - (WIN / 2 - HOP) / SR * 0)  # frame times are frame starts; the onset shows in the frame that first covers it


def db(x):
    return 10 * np.log10(np.maximum(x, 1e-12))


def analyse(path, bpm=None, name=None):
    L, R = read(path)
    n_fast = 1 << int(np.ceil(np.log2(len(L))))      # pad so the whole-file transforms stay fast for any length
    n_real = len(L)
    m = (L + R) / 2
    dur = len(m) / SR
    out = {'name': name or path, 'seconds': round(dur, 1)}

    # ---- pass 1: band energies per frame
    fine = band_matrix(list(zip(EDGES[:-1], EDGES[1:])), WIN, SR)
    grp = band_matrix([(lo, hi) for _, lo, hi in GROUPS], WIN, SR)
    subm = band_matrix([(0, 150)], WIN, SR)
    E, G, S = frames_power(m, WIN, HOP, SR, [fine, grp, subm])
    dt = HOP / SR
    nfr = len(E)
    ft = np.arange(nfr) * dt + WIN / 2 / SR          # frame centre times

    bpm_used, first = find_tempo(S[:, 0].astype(np.float64), dt, bpm)
    out['bpm'] = round(bpm_used, 2)
    beat = 60.0 / bpm_used
    step = beat / 4
    bar = beat * 4
    # the grid starts at the first beat phase nearest to zero (the track start is taken as a downbeat)
    t0 = (first + WIN / SR * 0.0) % beat
    if t0 > beat / 2:
        t0 -= beat
    out['grid_offset_ms'] = round(t0 * 1000, 1)
    nsteps = int((dur - t0) / step)
    nbars = nsteps // 16
    si = np.floor((ft - t0) / step).astype(int)
    ok = (si >= 0) & (si < nbars * 16)

    def per_step(X):
        acc = np.zeros((nbars * 16, X.shape[1]))
        cnt = np.bincount(si[ok], minlength=nbars * 16)[:, None]
        np.add.at(acc, si[ok], X[ok])
        return acc / np.maximum(cnt, 1)

    Es = per_step(E)                                  # steps x 24, power
    Gs = per_step(G)                                  # steps x 5
    F = db(Es).reshape(nbars, 16, NB)                 # the fingerprint of each bar
    floor = F.max() - 60
    F = np.maximum(F, floor)
    Gbar = db(Gs.reshape(nbars, 16, 5).mean(1))       # bar x 5 levels (dB)
    Wbar = db(Gs.reshape(nbars, 16, 5).mean(1).sum(1))  # whole mix per bar

    # "body": bars where the sub is within 10 dB of its usual level (the kick is in)
    sub = Gbar[:, 0]
    body = sub > np.percentile(sub, 90) - 10
    out['bars'] = int(nbars)
    out['body_bars'] = int(body.sum())

    gi_early = [np.where((EDGES[:-1] >= lo) & (EDGES[:-1] < hi))[0] for _, lo, hi in GROUPS]

    # ---- 1. sameness and change at each lag
    def dist(a, b):
        return np.abs(F[a] - F[b]).mean(axis=(1, 2))
    lagc = {}
    for Lg in LAGS:
        if Lg >= nbars:
            continue
        a = np.arange(nbars - Lg)
        d = dist(a, a + Lg)
        both = body[a] & body[a + Lg]
        if both.sum() >= 4:
            lagc[str(Lg)] = round(float(np.median(d[both])), 2)
    out['change_by_lag_db'] = lagc
    if '1' in lagc and lagc['1'] > 0:
        far = lagc.get('32', lagc.get('16'))
        out['drift_ratio_32_over_1'] = round(far / lagc['1'], 2) if far else None


    # ---- 1b. the same questions with loop phase taken out: only the level of each of 24 bands per bar
    # (a 12-step loop against a 16-step bar makes every bar's fingerprint differ; the bar's band levels do not)
    lev = F.mean(1)
    loud = Wbar > Wbar.max() - 20                    # quieter bars (the ends of long fades) are left out
    e1 = np.abs(lev[1:] - lev[:-1]).mean(1)
    pairs = loud[1:] & loud[:-1]
    emed = float(np.median(e1[pairs]))
    thr = max(3 * emed, 1.5)
    edges = []
    for b in np.where(pairs & (e1 > thr))[0]:
        per = [float(np.abs(lev[b + 1][g] - lev[b][g]).mean()) for g in gi_early]
        edges.append({'bar': int(b + 1), 'time_s': round(float(t0 + (b + 1) * bar), 1), 'change_db': round(float(e1[b]), 2),
                      'on_8_bar_line': bool((b + 1) % 8 == 0), 'mostly_in': GROUPS[int(np.argmax(per))][0]})
    out['hard_edges'] = {'median_bar_change_db': round(emed, 2), 'threshold_db': round(thr, 2), 'count': len(edges),
                         'per_100_bars': round(100 * len(edges) / max(int(pairs.sum()), 1), 1),
                         'largest_db': round(float(e1[pairs].max()), 2), 'list': edges}
    drift = {}
    for Lg in (1, 2, 4, 8, 16, 32, 64):
        if Lg < nbars:
            dd = np.abs(lev[Lg:] - lev[:-Lg]).mean(1); bb = body[Lg:] & body[:-Lg]
            if bb.sum() >= 4:
                drift[str(Lg)] = round(float(np.median(dd[bb])), 2)
    out['level_drift_by_lag_db'] = drift
    # how fast the band levels move: share of their movement in cycles shorter than 11 s, 11 to 50 s, and longer
    run = np.where(body)[0]
    if len(run) > 32:
        a, bnd = run[0], run[-1] + 1
        x = lev[a:bnd] - lev[a:bnd].mean(0)
        tr = np.linspace(-1, 1, len(x))[:, None]
        x = x - tr * (x * tr).sum(0) / (tr * tr).sum()
        Pw = (np.abs(np.fft.rfft(x * np.hanning(len(x))[:, None], axis=0)) ** 2).sum(1)
        fq = np.fft.rfftfreq(len(x), bar)
        tot_p = Pw[1:].sum() + 1e-20
        out['movement_share'] = {'faster_than_11s': round(float(Pw[fq > 1 / 11].sum() / tot_p), 2),
                                 'between_11_and_50s': round(float(Pw[(fq <= 1 / 11) & (fq >= 1 / 50)].sum() / tot_p), 2),
                                 'slower_than_50s': round(float(Pw[(fq < 1 / 50) & (fq > 0)].sum() / tot_p), 2)}

    # ---- 2. sudden changes
    d1 = dist(np.arange(nbars - 1), np.arange(1, nbars))
    in_body = body[:-1] & body[1:]
    med = float(np.median(d1[in_body])) if in_body.any() else float(np.median(d1))
    out['bar_to_bar_change_db'] = {'median': round(med, 2), 'p95': round(float(np.percentile(d1[in_body], 95)), 2),
                                   'max': round(float(d1[in_body].max()), 2),
                                   'surprise_ratio_max_over_median': round(float(d1[in_body].max() / max(med, 1e-6)), 1),
                                   'share_of_near_identical_bar_pairs': round(float((d1[in_body] < 0.25).mean()), 2)}
    fine_lo = EDGES[:-1]
    gi = [np.where((fine_lo >= lo) & (fine_lo < hi))[0] for _, lo, hi in GROUPS]
    jumps = []
    cand = np.where(in_body)[0]
    for b in cand[np.argsort(-d1[cand])][:12]:
        per = [float(np.abs(F[b + 1][:, g] - F[b][:, g]).mean()) for g in gi]
        jumps.append({'bar': int(b + 1), 'time_s': round(float(t0 + (b + 1) * bar), 1), 'change_db': round(float(d1[b]), 2),
                      'x_median': round(float(d1[b] / max(med, 1e-6)), 1), 'mostly_in': GROUPS[int(np.argmax(per))][0]})
    out['biggest_jumps'] = sorted(jumps, key=lambda j: j['time_s'])

    # ---- 3. low end
    X = np.fft.rfft(m, n_fast)
    fx = np.fft.rfftfreq(n_fast, 1 / SR)
    Xl = X.copy(); Xl[(fx < 25) | (fx > 120)] = 0
    lowsig = np.fft.irfft(Xl, n_fast)[:n_real]
    env = np.abs(lowsig)
    k = int(0.006 * SR)
    env = np.convolve(env, np.ones(k) / k, 'same')
    # fold the sub envelope onto one beat, body bars only
    nbin = 48
    tt = (np.arange(len(m)) / SR - t0)
    bidx = np.floor(tt / bar).astype(int)
    good = (bidx >= 0) & (bidx < nbars)
    good[good] &= body[bidx[good]]
    phb = ((tt[good] / beat) % 1.0 * nbin).astype(int)
    shape = np.bincount(phb, weights=env[good], minlength=nbin) / np.maximum(np.bincount(phb, minlength=nbin), 1)
    shape_db = 20 * np.log10(shape / shape.max() + 1e-9)
    low = {}
    low['beat_shape_db'] = [round(float(v), 1) for v in shape_db[::4]]            # 12 points across one beat
    low['sub_trough_db'] = round(float(-shape_db.min()), 1)                      # how far the sub falls between kicks
    low['sub_duty_within_6db'] = round(float((shape_db > -6).mean()), 2)         # share of the beat the sub stays near its peak
    # off-beat fill: sub level in the second half of the beat against the first quarter
    low['offbeat_vs_hit_db'] = round(float(20 * np.log10(shape[nbin // 2:nbin * 7 // 8].mean() / shape[:nbin // 4].mean() + 1e-9)), 1)
    seg = np.where(good)[0]
    if len(seg) > SR * 16:
        # average spectrum of eight 8-second pieces spread over the body
        acc = 0
        for a in seg[np.linspace(0, len(seg) - SR * 8 - 1, 8).astype(int)]:
            ch = m[a:a + SR * 8]
            if len(ch) == SR * 8:
                acc = acc + np.abs(np.fft.rfft(ch * np.hanning(len(ch)))) ** 2
        fr = np.fft.rfftfreq(SR * 8, 1 / SR)
        sel = (fr > 28) & (fr < 120)
        low['strongest_sub_hz'] = round(float(fr[sel][np.argmax(acc[sel])]), 1)
    Xl2 = np.fft.rfft(L, n_fast); Xr2 = np.fft.rfft(R, n_fast)
    Xl2[fx > 150] = 0; Xr2[fx > 150] = 0
    l2, r2 = np.fft.irfft(Xl2, n_fast)[:n_real], np.fft.irfft(Xr2, n_fast)[:n_real]
    low['mono_correlation_below_150'] = round(float((l2 * r2).sum() / (np.sqrt((l2 * l2).sum() * (r2 * r2).sum()) + 1e-20)), 3)
    tot = Gs.reshape(nbars, 16, 5).mean(1)[body].sum(0)
    share = db(tot / tot.sum())
    low['band_share_db'] = {GROUPS[i][0]: round(float(share[i]), 1) for i in range(5)}
    low['sub_minus_lowmid_db'] = round(float(share[0] - share[1]), 1)
    low['sub_level_wobble_db'] = round(float(np.std(np.diff(sub[body]))), 2)      # bar-to-bar unsteadiness of the sub
    low['sub_level_range_db'] = round(float(np.percentile(sub[body], 95) - np.percentile(sub[body], 5)), 1)
    out['low_end'] = low

    # ---- 4. the pitched voice in the middle (150..2500 Hz), on a 11 kHz copy for finer pitch
    sr2 = 11025
    l2_, r2_ = read(path, sr2)
    m2 = (l2_ + r2_) / 2
    win2, hop2 = 2048, 128
    fr2 = np.fft.rfftfreq(win2, 1 / sr2)
    sel = np.where((fr2 >= 150) & (fr2 <= 2500))[0]
    n2 = 1 + (len(m2) - win2) // hop2
    view = np.lib.stride_tricks.sliding_window_view(m2, win2)[::hop2]
    w2 = np.hanning(win2)
    ft2 = np.arange(n2) * hop2 / sr2 + win2 / 2 / sr2
    si2 = np.floor((ft2 - t0) / step).astype(int)
    spec = np.zeros((nbars * 16, len(sel)))
    cnt = np.zeros(nbars * 16)
    for a in range(0, n2, 2000):
        P = np.abs(np.fft.rfft(view[a:a + 2000] * w2, axis=1)[:, sel]) ** 2
        s = si2[a:a + 2000]
        okk = (s >= 0) & (s < nbars * 16)
        np.add.at(spec, s[okk], P[okk]); np.add.at(cnt, s[okk], 1)
    spec /= np.maximum(cnt, 1)[:, None]
    # whiten: divide by the track's own median spectrum, so a steady drone or the kick's harmonics do not win every step
    base = np.median(spec[np.repeat(body, 16)], axis=0) + 1e-12
    pk = np.argmax(spec, axis=1)
    medv = np.median(spec, axis=1) + 1e-12
    prom = db(spec[np.arange(len(pk)), pk] / medv)                     # how far the strongest partial stands above the rest
    pkc = np.clip(pk, 1, len(sel) - 2)
    a_, b_, c_ = [np.log(spec[np.arange(len(pk)), pkc + o] + 1e-20) for o in (-1, 0, 1)]
    den = a_ - 2 * b_ + c_
    off = 0.5 * (a_ - c_) / np.where(den != 0, den, 1.0)
    fpk = fr2[sel][pkc] + off * (fr2[1] - fr2[0])
    midi = 69 + 12 * np.log2(np.maximum(fpk, 1) / 440.0)
    total_step = Es.sum(1) + 1e-12
    # energy of the peak (3 bins) against the whole mix in that step. The two spectra use different windows, so this is relative only.
    pkE = spec[np.arange(len(pk)), pkc - 1] + spec[np.arange(len(pk)), pkc] + spec[np.arange(len(pk)), pkc + 1]
    midE = spec.sum(1) + 1e-12
    peak_share = db(pkE / midE)
    M = np.round(midi).astype(int).reshape(nbars, 16)
    PR = prom.reshape(nbars, 16)
    strong = PR > 15
    notes_per_bar, moves_per_bar, span = [], [], []
    for b in range(nbars):
        if not body[b]:
            continue
        mm = M[b][strong[b]]
        notes_per_bar.append(len(set(mm.tolist())))
        seq = M[b]; st = strong[b]
        mv = sum(1 for i in range(1, 16) if st[i] and st[i - 1] and seq[i] != seq[i - 1])
        moves_per_bar.append(mv)
        span.append(int(mm.max() - mm.min()) if len(mm) else 0)
    voice = {'distinct_notes_per_bar_median': float(np.median(notes_per_bar)) if notes_per_bar else None,
             'distinct_notes_per_bar_p90': float(np.percentile(notes_per_bar, 90)) if notes_per_bar else None,
             'note_moves_per_bar_median': float(np.median(moves_per_bar)) if moves_per_bar else None,
             'span_semitones_median': float(np.median(span)) if span else None,
             'prominence_db_median': round(float(np.median(PR[body])), 1),
             'share_of_steps_with_a_clear_pitch': round(float(strong[body].mean()), 2),
             'peak_share_of_mid_db_median': round(float(np.median(peak_share.reshape(nbars, 16)[body])), 1)}
    # pattern switches: the bar's note pattern (which steps carry which strong note) differs from the previous bar's
    pat = np.where(strong, M, -1)
    diff = (pat[1:] != pat[:-1]).sum(1)
    voice['steps_that_differ_from_previous_bar_median'] = float(np.median(diff[in_body]))
    # mid-band energy pattern: change in the 350..5k part of the fingerprint only, bar to bar (hears filter, level and rhythm changes of the voice)
    mg = np.concatenate([gi[2], gi[3]])
    dmid = np.abs(F[1:][:, :, mg] - F[:-1][:, :, mg]).mean(axis=(1, 2))
    mmed = float(np.median(dmid[in_body]))
    ev = []
    for b in cand[np.argsort(-dmid[cand])][:8]:
        ev.append({'bar': int(b + 1), 'time_s': round(float(t0 + (b + 1) * bar), 1), 'x_median': round(float(dmid[b] / max(mmed, 1e-6)), 1)})
    voice['biggest_mid_band_switches'] = sorted(ev, key=lambda j: j['time_s'])
    voice['mid_band_surprise_ratio'] = round(float(dmid[in_body].max() / max(mmed, 1e-6)), 1)
    out['pitched_voice'] = voice

    # ---- 5. entries and exits per band
    ent = {}
    for i, (nm, _, _) in enumerate(GROUPS + [('whole mix', 0, 0)]):
        lv = Gbar[:, i] if i < 5 else Wbar
        act = lv > lv.max() - 45
        st1 = np.abs(np.diff(lv)); pair = act[1:] & act[:-1]
        st4 = np.abs(lv[4:] - lv[:-4]); pair4 = act[4:] & act[:-4]
        # fastest 6 dB move: the fewest bars over which the level changes by 6 dB
        fastest = None
        for span_b in (1, 2, 4, 8, 16, 32):
            if span_b >= nbars:
                break
            dd = np.abs(lv[span_b:] - lv[:-span_b]); pp = act[span_b:] & act[:-span_b]
            if pp.any() and dd[pp].max() >= 6:
                fastest = span_b
                break
        ent[nm] = {'largest_bar_step_db': round(float(st1[pair].max()), 2) if pair.any() else None,
                   'p95_bar_step_db': round(float(np.percentile(st1[pair], 95)), 2) if pair.any() else None,
                   'largest_4bar_step_db': round(float(st4[pair4].max()), 2) if pair4.any() else None,
                   'bars_for_fastest_6db_move': fastest}
    out['entries_and_exits'] = ent

    # ---- polymetre: does the mid/high pattern repeat at a length other than the bar?
    hi = db(Gs[:, 2] + Gs[:, 3] + Gs[:, 4])
    on = np.maximum(np.diff(hi), 0)
    bs = np.repeat(body, 16)[1:]
    on = on[bs] - on[bs].mean()
    if len(on) > 256:
        nf = 1 << int(np.ceil(np.log2(2 * len(on))))
        ac = np.fft.irfft(np.abs(np.fft.rfft(on, nf)) ** 2, nf)[:len(on)]
        ac = ac / ac[0]
        out['step_repeat_strength'] = {str(l): round(float(ac[l]), 2) for l in (2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 14, 16)}

    extra = {'F': F.astype(np.float32), 'Gbar': Gbar, 'Wbar': Wbar, 'body': body, 'd1': d1, 'dmid': dmid, 't0': t0, 'bar': bar,
             'M': M, 'PR': PR, 'shape_db': shape_db}
    return out, extra


if __name__ == '__main__':
    a = sys.argv
    bpm = float(a[a.index('--bpm') + 1]) if '--bpm' in a else None
    name = a[a.index('--name') + 1] if '--name' in a else None
    r, extra = analyse(a[1], bpm, name)
    if '--json' in a:
        json.dump(r, open(a[a.index('--json') + 1], 'w'), indent=1)
    if '--npz' in a:
        np.savez_compressed(a[a.index('--npz') + 1], **extra)
    print(json.dumps(r, indent=1))
