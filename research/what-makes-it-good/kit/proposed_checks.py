#!/usr/bin/env python3
"""proposed_checks.py: checks proposed for the swarm's grader and verifier. A proposal, not wired into anything.

usage: python3 proposed_checks.py track.(wav|mp3) [--score score.json] [--bpm 132] [--json out.json]

Each line says PASS, FLAG or INFO, the measured value, the limit, and what the limit rests on:
  verdict  = placed between proof 01 and proof 02 from his two verdict records (two pieces only, so provisional)
  sources  = from published sources on the genre (see NOTES.md), not yet checked against his ears
  none     = a number worth watching, no limit yet
The audio checks work on any file. The score checks need the swarm's score.json.
verify.js (owned by the swarm proof thread) is not changed by this file.
"""
import sys, os, json, subprocess, tempfile
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import listen

LIMITS = {'hard_edges_max': 2, 'voice_level_max_db': -17.0, 'mono_min': 0.95, 'sub_wobble_max_db': 0.5,
          'tempo': (120, 140), 'line_level_max_db': -17.0, 'min_glide_phrases': 2, 'move_share_max': 0.35}


def audio_checks(path, bpm=None):
    r, _ = listen.analyse(path, bpm)
    rows = []
    he = r['hard_edges']
    rows.append(('eased changes: hard edges in the spectrum', he['count'], '<= %d' % LIMITS['hard_edges_max'], 'verdict',
                 he['count'] <= LIMITS['hard_edges_max'], 'at ' + ', '.join('%.0f s' % e['time_s'] for e in he['list'][:14]) if he['list'] else ''))
    v = None
    try:
        with tempfile.TemporaryDirectory() as td:
            cmd = [sys.executable, os.path.join(HERE, 'experimental', 'voice.py'), path, '--json', os.path.join(td, 'v.json')]
            if bpm:
                cmd += ['--bpm', str(bpm)]
            subprocess.run(cmd, capture_output=True, check=True)
            v = json.load(open(os.path.join(td, 'v.json')))['summary']
    except Exception as e:                                    # voice.py needs librosa and scipy
        rows.append(('lead: level of the plucked voice against the mix', None, '', 'verdict', None, 'not measured: %s' % type(e).__name__))
    if v:
        lv = v['voice_level_db_median']
        rows.append(('lead: level of the plucked voice against the mix (dB, about +-2)', lv, '<= %.0f' % LIMITS['voice_level_max_db'], 'verdict',
                     lv <= LIMITS['voice_level_max_db'], ''))
    le = r['low_end']
    rows.append(('low end: mono below 150 Hz (1 = fully mono)', le['mono_correlation_below_150'], '>= %.2f' % LIMITS['mono_min'], 'sources',
                 le['mono_correlation_below_150'] >= LIMITS['mono_min'], ''))
    rows.append(('low end: bar-to-bar wobble of the sub level (dB)', le['sub_level_wobble_db'], '<= %.1f' % LIMITS['sub_wobble_max_db'], 'verdict',
                 le['sub_level_wobble_db'] <= LIMITS['sub_wobble_max_db'], 'weak: he did not fault either low end'))
    rows.append(('low end: strongest sub frequency (Hz)', le.get('strongest_sub_hz'), '', 'none', None, 'should sit on the key note'))
    rows.append(('low end: how far the sub falls inside one beat (dB)', le['sub_trough_db'], '', 'none', None, ''))
    rows.append(('low end: sub minus low-mid (dB)', le['sub_minus_lowmid_db'], '', 'none', None, ''))
    rows.append(('tempo (BPM)', r['bpm'], '%d..%d' % LIMITS['tempo'], 'sources', LIMITS['tempo'][0] <= r['bpm'] <= LIMITS['tempo'][1], ''))
    sr = r.get('step_repeat_strength', {})
    if sr:
        odd = max(((sr[k], k) for k in sr if 16 % int(k) != 0), default=(0, ''))
        rows.append(('a loop that runs against the bar (repeat length in sixteenths)', odd[1] if odd[0] > sr.get('16', 1) else 'none heard', '', 'sources', None,
                     'strength %.2f against %.2f at 16' % (odd[0], sr.get('16', 0))))
    d = r['level_drift_by_lag_db']
    rows.append(('sameness: change one bar apart (dB)', d.get('1'), '', 'none', None, ''))
    rows.append(('novelty: change 32 bars apart (dB)', d.get('32'), '', 'none', None, 'needs reference tracks to set a band'))
    ms = r.get('movement_share')
    if ms:
        rows.append(('share of movement in 11 to 50 s cycles', ms['between_11_and_50s'], '', 'sources', None, 'one thesis puts most slow modulation here'))
    rows.append(('mid band 350 Hz..1.4 kHz share of the mix (dB)', le['band_share_db']['mid 350-1.4k'], '', 'none', None, ''))
    return rows, r


def score_checks(score_path):
    s = json.load(open(score_path))
    ev = s['events']
    rows = []
    moves = [e for e in ev if e['move']['op'] != 'hold']
    slots = s['clock']['phrases'] * len(s['initial'])          # one turn per part per phrase
    share = len(moves) / max(slots, 1)
    rows.append(('score: share of turns that change something', round(share, 2), '<= %.2f' % LIMITS['move_share_max'], 'verdict',
                 share <= LIMITS['move_share_max'], '%d moves in %d turns' % (len(moves), slots)))
    overs = [e['move'].get('over', 0) for e in moves]
    rows.append(('score: shortest glide (phrases; 0 = at once)', min(overs) if overs else None, '>= %d' % LIMITS['min_glide_phrases'], 'verdict',
                 (min(overs) if overs else 0) >= LIMITS['min_glide_phrases'], ''))
    lm = [e for e in moves if e['part'] == 'line' and (e['move']['op'] == 'step' or e['move'].get('param') == 'length')]
    rows.append(('score: times the lead changes its notes or loop length', len(lm), '', 'none', None,
                 'at phrases ' + ', '.join(str(e['phrase']) for e in lm)))
    heard = s.get('heard') or []
    rel = [h['line'] - h['master'] for h in heard if h.get('line', -120) > -45 and h.get('kick', -120) > -30]
    if rel:
        rel.sort(); med = rel[len(rel) // 2]
        rows.append(("score: lead against the mix, by the engine's own meters (dB)", round(med, 1), '<= %.0f' % LIMITS['line_level_max_db'], 'verdict',
                     med <= LIMITS['line_level_max_db'], ''))
    return rows


if __name__ == '__main__':
    a = sys.argv
    bpm = float(a[a.index('--bpm') + 1]) if '--bpm' in a else None
    rows, r = audio_checks(a[1], bpm)
    if '--score' in a:
        rows += score_checks(a[a.index('--score') + 1])
    for name, val, lim, basis, ok, note in rows:
        tag = 'INFO' if ok is None else ('PASS' if ok else 'FLAG')
        print(tag.ljust(5), name.ljust(66), str(val).ljust(12), lim.ljust(10), basis.ljust(8), note)
    if '--json' in a:
        json.dump({'checks': [dict(zip(('name', 'value', 'limit', 'basis', 'ok', 'note'), x)) for x in rows], 'listen': r}, open(a[a.index('--json') + 1], 'w'), indent=1)
