#!/usr/bin/env python3
"""verdict03_checks.py: checks on a swarm score (protocol 0.3, eight parts) drawn from the verdict on Swarm mix 01.
Reads scores only, changes nothing. usage: python3 verdict03_checks.py score.json [score.json ...] [--overlap 6] [--json out]
With several scores it also treats them as one mix (track k starts at phrase k * (phrases - overlap)).

What it reports, per track and for the mix:
  sweeps      the texture part's noise-band kinds (air, tide, swell): how much of the time one is sounding,
              how many separate rise-and-fall or riser cycles that makes, and whether a track opens on one
  effect lvl  texture against the whole mix and against the lead, from the engine's own meters ('heard')
  lead        changes to the lead's notes or loop length while it can be heard, and for how many phrases the
              pattern is a mix of old and new (the engine picks old or new per note during a glide)
Limits are provisional: they come from three verdicts by one listener."""
import sys, json, argparse, statistics as st

NOISE_KINDS = {0: 'air', 3: 'tide', 5: 'swell'}      # bands of filtered noise
CYCLE_BARS = {3: [16, 8, 4, 2], 5: [8, 4, 2, 1]}      # tide, swell: bars per cycle by 'motion'
LIMITS = {
    'sweep_share_max': 0.25,        # share of phrases with a moving noise band (tide or swell) sounding
    'sweep_cycles_max': 4,          # "you use it like a couple times and then don't reuse it"
    'opens_on_noise_max': 0,        # tracks after the first that fade in on a noise band during the blend
    'texture_vs_lead_max_db': 0.0,  # the sauce should not sit above the lead
    'texture_vs_mix_max_db': -18.0, # provisional: his "way too loud" was about -14
    'lead_changes_heard_max': 0,    # "the pattern needs to stay consistent" (his words; proof 02 had one glided change and he did not fault it)
}

def timeline(score, part):
    """state of one part at every phrase boundary 0..N, plus glide windows [(param, start, end, before, after)]"""
    N = score['clock']['phrases']
    cur = json.loads(json.dumps(score['initial'][part]))
    glides = []
    for e in score['events']:
        if e['part'] != part or e['move']['op'] == 'hold':
            continue
        m = e['move']
        key = m['param'] if m['op'] == 'nudge' else 'steps[%d]' % m['index']
        glides.append((key, e['phrase'], e['phrase'] + m.get('over', 0), e['before'], e['after']))
    def value(key, p):
        if key.startswith('steps['):
            v = cur['steps'][int(key[6:-1])]
        else:
            v = cur[key]
        mix = None
        for (k, a, b, bf, af) in glides:
            if k != key:
                continue
            if p >= b:
                v = af
            elif p >= a:
                mix = (bf, af, (p - a) / max(1, b - a)); v = af
        return v, mix
    return N, glides, value

def track_report(score):
    has_tex = 'texture' in score['initial']
    N, tg, tv = timeline(score, 'texture') if has_tex else (score['clock']['phrases'], [], None)
    _, lg, lv = timeline(score, 'line')
    heard = score.get('heard') or []
    out = {'phrases': N}
    # --- texture: which phrases have a noise band sounding, and how many cycles of the moving kinds
    noise_ph, moving_ph, cycles = [], [], 0.0
    bars = score['clock']['barsPerPhrase']
    for p in range(N if has_tex else 0):
        on, onmix = tv('on', p + 0.5)
        sounding = on == 1 or onmix is not None
        kind, kmix = tv('kind', p + 0.5)
        kinds = {kind} if kmix is None else {kmix[0], kmix[1]}
        motion, _ = tv('motion', p + 0.5)
        if sounding and kinds & set(NOISE_KINDS):
            noise_ph.append(p)
        mk = kinds & set(CYCLE_BARS)
        if sounding and mk:
            moving_ph.append(p)
            cycles += max(bars / CYCLE_BARS[k][int(motion)] for k in mk)
    out['noise_band_phrases'] = noise_ph
    out['moving_sweep_phrases'] = moving_ph
    out['sweep_cycles'] = round(cycles)
    k0 = tv('kind', 0)[0] if has_tex else None
    on_first = [g for g in tg if g[0] == 'on' and g[4] == 1]
    out['opens_on_noise_band'] = bool(on_first and on_first[0][1] <= 1 and k0 in NOISE_KINDS)
    # --- levels from the engine's meters
    if heard:
        full = [h for i, h in enumerate(heard) if has_tex and i >= 4 and h['kick'] - h['master'] > -6 and h['texture'] > -60]
        if full:
            out['texture_vs_mix_db'] = round(st.median(h['texture'] - h['master'] for h in full), 1)
            out['texture_vs_mix_loudest_db'] = round(max(h['texture'] - h['master'] for h in heard[2:]), 1)
            ll = [h for h in full if h['line'] > -60]
            if ll:
                out['lead_vs_mix_db'] = round(st.median(h['line'] - h['master'] for h in ll), 1)
                out['texture_vs_lead_db'] = round(st.median(h['texture'] - h['line'] for h in ll), 1)
    # --- lead: pattern settings (notes, loop length) changed while it can be heard
    on_g = [g for g in lg if g[0] == 'on']
    heard_from = min([g[1] for g in on_g if g[4] == 1], default=None)
    full_from = min([g[2] for g in on_g if g[4] == 1], default=None)
    changes = []
    for (k, a, b, bf, af) in lg:
        if k == 'length' or k.startswith('steps['):
            when = 'silent' if heard_from is None or b <= heard_from else ('fading in' if a < full_from else 'heard')
            changes.append({'what': k, 'from_phrase': a, 'to_phrase': b, 'before': bf, 'after': af, 'when': when})
    out['lead_fades_in'] = [heard_from, full_from]
    out['lead_pattern_changes'] = changes
    out['lead_changes_heard'] = sum(1 for c in changes if c['when'] != 'silent')
    out['lead_mixed_pattern_phrases'] = sum(c['to_phrase'] - c['from_phrase'] for c in changes if c['when'] != 'silent')
    _, _ = lv('length', N)
    out['lead_loop_at_end'] = {'length': lv('length', N)[0], 'steps': [lv('steps[%d]' % i, N)[0] for i in range(16)]}
    out['lead_loop_at_start'] = {'length': lv('length', full_from or 0)[0], 'steps': [lv('steps[%d]' % i, full_from or 0)[0] for i in range(16)]}
    return out

def flag(v, lim, hi=True):
    return 'FLAG' if (v > lim if hi else v < lim) else 'PASS'

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('scores', nargs='+'); ap.add_argument('--overlap', type=int, default=6); ap.add_argument('--json')
    a = ap.parse_args()
    scores = [json.load(open(p)) for p in a.scores]
    reps = [track_report(s) for s in scores]
    L = LIMITS
    for p, s, r in zip(a.scores, scores, reps):
        name = (s.get('direction') or {}).get('name', p) if isinstance(s.get('direction'), dict) else p
        N = r['phrases']
        print('== %s (%d phrases)' % (name, N))
        sh = len(r['moving_sweep_phrases']) / N
        print('  %s  moving noise sweep sounding: %.0f%% of phrases (limit %.0f%%), any noise band %.0f%%' % (flag(sh, L['sweep_share_max']), 100 * sh, 100 * L['sweep_share_max'], 100 * len(r['noise_band_phrases']) / N))
        print('  %s  sweep cycles (rise and fall, or riser): %d (limit %d)' % (flag(r['sweep_cycles'], L['sweep_cycles_max']), r['sweep_cycles'], L['sweep_cycles_max']))
        print('  INFO  opens on a noise band: %s' % r['opens_on_noise_band'])
        if 'texture_vs_mix_db' in r:
            print('  %s  texture against the mix: %.1f dB (limit %.1f), loudest phrase %.1f' % (flag(r['texture_vs_mix_db'], L['texture_vs_mix_max_db']), r['texture_vs_mix_db'], L['texture_vs_mix_max_db'], r['texture_vs_mix_loudest_db']))
        if 'texture_vs_lead_db' in r:
            print('  %s  texture against the lead: %+.1f dB (limit %+.1f); lead against the mix %.1f' % (flag(r['texture_vs_lead_db'], L['texture_vs_lead_max_db']), r['texture_vs_lead_db'], L['texture_vs_lead_max_db'], r['lead_vs_mix_db']))
        print('  %s  lead pattern changes while it can be heard: %d (limit %d), pattern mixed for %d phrases' % (flag(r['lead_changes_heard'], L['lead_changes_heard_max']), r['lead_changes_heard'], L['lead_changes_heard_max'], r['lead_mixed_pattern_phrases']))
        for c in r['lead_pattern_changes']:
            print('        %-9s %s -> %s over phrases %d to %d (%s)' % (c['what'], c['before'], c['after'], c['from_phrase'], c['to_phrase'], c['when']))
    mix = None
    if len(scores) > 1:
        N = scores[0]['clock']['phrases']; step = N - a.overlap; total = step * (len(scores) - 1) + N
        mv, nb = set(), set()
        for k, r in enumerate(reps):
            mv |= {k * step + p for p in r['moving_sweep_phrases']}; nb |= {k * step + p for p in r['noise_band_phrases']}
        blends = []
        for k in range(1, len(scores)):
            o, i = reps[k - 1], reps[k]
            same = o['lead_loop_at_end'] == i['lead_loop_at_start']
            out_changes = [c for c in o['lead_pattern_changes'] if c['to_phrase'] > step and c['when'] != 'silent']
            blends.append({'into_track': k + 1, 'incoming_opens_on_noise_band': i['opens_on_noise_band'], 'two_lead_patterns_at_once': not same,
                           'outgoing_lead_changes_in_blend': len(out_changes)})
        opens = sum(1 for b in blends if b['incoming_opens_on_noise_band'])
        mix = {'phrases': total, 'moving_sweep_share': round(len(mv) / total, 2), 'noise_band_share': round(len(nb) / total, 2),
               'sweep_cycles': sum(r['sweep_cycles'] for r in reps), 'blends': blends, 'blends_opening_on_noise': opens,
               'lead_changes_heard': sum(r['lead_changes_heard'] for r in reps)}
        print('== the mix (%d phrases)' % total)
        print('  %s  moving noise sweep sounding: %.0f%% of the mix (limit %.0f%%); any noise band %.0f%%' % (flag(mix['moving_sweep_share'], L['sweep_share_max']), 100 * mix['moving_sweep_share'], 100 * L['sweep_share_max'], 100 * mix['noise_band_share']))
        print('  %s  sweep cycles in the mix: %d (limit %d)' % (flag(mix['sweep_cycles'], L['sweep_cycles_max']), mix['sweep_cycles'], L['sweep_cycles_max']))
        print('  %s  blends where the incoming track opens on a noise band: %d of %d (limit %d)' % (flag(opens, L['opens_on_noise_max']), opens, len(blends), L['opens_on_noise_max']))
        print('  %s  lead pattern changes while heard, all tracks: %d' % (flag(mix['lead_changes_heard'], 0), mix['lead_changes_heard']))
        for b in blends:
            print('        blend into track %d: two different lead patterns at once %s, outgoing lead still changing %d' % (b['into_track'], b['two_lead_patterns_at_once'], b['outgoing_lead_changes_in_blend']))
    if a.json:
        json.dump({'limits': L, 'tracks': reps, 'mix': mix}, open(a.json, 'w'), indent=1)

if __name__ == '__main__':
    main()
