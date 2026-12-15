"""validate.py track.wav score.json : compare voice.py output with the score (ground truth). Checking only."""
import sys, json, numpy as np
sys.path.insert(0, '/home/user/work/voice')
import voice as V

path, score = sys.argv[1], sys.argv[2]
r = V.analyse(path, bpm=132.0)
s = json.load(open(score))
h = s.get('heard')
ev = {}
for e in s['events']:
    m = e['move']
    if m.get('op') == 'hold':
        continue
    ev.setdefault(e['phrase'], []).append('%s %s %s->%s%s' % (e['part'], m.get('param', 'step%s' % m.get('index', '')), e.get('before'), e.get('after'),
                                                             (' over %d' % m['over']) if 'over' in m else ''))
print('grid offset ms', r['grid_offset_ms'])
est, tru = [], []
for p in r['phrases']:
    i = p['phrase']
    t = (h[i]['line'] - h[i]['master']) if h and i < len(h) else None
    if t is not None and t > -45:
        est.append(p['voice_db']); tru.append(t)
    print('%2d est %6.1f truth %s %-34s per %s ac3/12/16 %s cen %s' % (i, p['voice_db'], ('%6.1f' % t) if t is not None else '   n/a',
          ' '.join(p['notes']) if p['present'] else '(none)', p['period_steps'], p['ac_3_12_16'], p['centroid_hz']))
if len(est) > 2:
    est, tru = np.array(est), np.array(tru)
    print('LEVEL n=%d corr %.2f mean err %.2f dB mean abs err %.2f dB max abs %.1f' % (len(est), np.corrcoef(est, tru)[0, 1], (est - tru).mean(),
          np.abs(est - tru).mean(), np.abs(est - tru).max()))
    if h:
        fa = [(p['phrase'], p['voice_db']) for p in r['phrases'] if p['phrase'] < len(h) and h[p['phrase']]['line'] - h[p['phrase']]['master'] < -45 and p['present']]
        print('phrases reported as voice where the line is silent or below -45:', fa)
print('CHANGES')
for e in r['changes']:
    ph = int(round(e['phrase']))
    near = {k: ev.get(k) for k in (ph - 1, ph, ph + 1) if ev.get(k)}
    print(' %6.1fs ph %5.2f %-7s size %.2f one-bar %.2f took %2d bars %-6s | score: %s' % (e['t'], e['phrase'], e['kind'], e['size'], e['one_bar_share'] * e['total'],
          e['bars_taken'], e['shape'], json.dumps(near)))
print(json.dumps(r['summary']))
