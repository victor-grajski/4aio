#!/usr/bin/env python3
"""pattern_hold.py: does any part change its pattern while it can be heard, and above all while it is fading in?
From the verdict on Swarm mix 02 ("Don't mess with the pattern as you're fading it in. Patterns stay consistent.").
Reads swarm scores (protocol 0.1 to 0.4), changes nothing.
usage: python3 pattern_hold.py score.json [score.json ...] [--overlap 6] [--json out]
With several scores it treats them as one mix: track k starts at phrase k * (phrases - overlap), and the first
`overlap` phrases of every track after the first are a fade-in done by the mixer.

Why it matters in this engine: a pattern setting cannot glide. During a glide every hit takes the old or the new
setting at random, the new one more often as the glide goes on (Engine.pick). So a pattern change that "glides"
over 2 phrases is 29 seconds of a shuffled pattern.

A pattern change is sorted into one of four cases:
  silent       the part cannot be heard during the change                               (fine)
  fading in    the change overlaps the part's own fade-in or a rise of its level, or starts within
               GRACE phrases after one (or after an earlier change that itself counted), or falls in
               the mixer's fade-in of the track: the part has not yet been left alone         (what he faulted)
  rising       the part is still QUIET_DB or more under its loudest phrase                  (reads as fading in)
  steady       heard, at a settled level                                                    (unsettled: see NOTES)
"""
import sys, json, argparse

PATTERN = {            # settings the engine picks per hit, by part: which steps sound, on which note
    'bass': ['motion', 'note'],
    'hats': ['density', 'open'],
    'perc': ['hits', 'rotate', 'length'],
    'line': ['length', 'steps'],
}
PER_HIT_SOUND = {'perc': ['timbre', 'decay']}   # not a pattern, but also switched per hit during a glide
SILENT_DB = -60.0
GRACE = 2          # phrases after a fade-in or level rise ends in which a change still counts as "fading in"
QUIET_DB = 6.0     # under its own loudest phrase by this much = still rising
LIMITS = {'fading_in_max': 0, 'rising_max': 0}

def moves(score, part):
    out = []
    for e in score['events']:
        if e['part'] != part or e['move']['op'] == 'hold':
            continue
        m = e['move']
        key = m['param'] if m['op'] == 'nudge' else 'steps'
        label = key if m['op'] == 'nudge' else 'steps[%d]' % m['index']
        out.append({'key': key, 'label': label, 'start': e['phrase'], 'end': e['phrase'] + max(1, m.get('over', 1)),
                    'before': e.get('before'), 'after': e.get('after')})
    return out

def part_report(score, part, mixer_fade_in=0, mixer_fade_out=0):
    N = score['clock']['phrases']
    heard = [h.get(part, -120.0) for h in (score.get('heard') or [])]
    peak = max(heard) if heard else -120.0
    mv = moves(score, part)
    rises = [m for m in mv if (m['key'] == 'on' and (m['after'] or 0) > (m['before'] or 0)) or
             (m['key'] == 'level' and (m['after'] or 0) > (m['before'] or 0))]
    rows = []
    chain_end = None       # end of the last pattern change that itself counted as fading in
    for m in mv:
        kind = 'pattern' if m['key'] in PATTERN.get(part, []) else ('sound switched per hit' if m['key'] in PER_HIT_SOUND.get(part, []) else None)
        if not kind:
            continue
        a, b = m['start'], min(N, m['end'])
        lv = [heard[p] for p in range(a, b) if p < len(heard)]
        loudest = max(lv) if lv else -120.0
        reasons = []
        if loudest < SILENT_DB:
            case = 'silent'
        else:
            for r in rises:
                if r['start'] < b and a < r['end']:
                    reasons.append('during its own %s' % ('fade-in' if r['key'] == 'on' else 'level rise'))
                elif 0 <= a - r['end'] < GRACE:
                    reasons.append('%d phrase(s) after its %s ends' % (a - r['end'], 'fade-in' if r['key'] == 'on' else 'level rise'))
            if not reasons and chain_end is not None and 0 <= a - chain_end < GRACE:
                reasons.append('%d phrase(s) after its last change, itself made while fading in' % (a - chain_end))
            if mixer_fade_in and a < mixer_fade_in:
                reasons.append("in the mixer's fade-in of the track")
            if reasons:
                case = 'fading in'
                if kind == 'pattern': chain_end = b
            elif peak - heard[min(a, len(heard) - 1)] >= QUIET_DB:
                case = 'rising'; reasons.append('%.0f dB under its loudest phrase' % (peak - heard[min(a, len(heard) - 1)]))
            else:
                case = 'steady'
            if mixer_fade_out and b > N - mixer_fade_out:
                reasons.append("in the mixer's fade-out of the track")
        rows.append({'part': part, 'what': m['label'], 'kind': kind, 'from': m['before'], 'to': m['after'], 'start': a, 'end': b,
                     'case': case, 'why': sorted(set(reasons)), 'level_db': round(loudest, 1), 'shuffled_phrases': 0 if case == 'silent' else b - a})
    return rows

def report(scores, overlap=6):
    out = {'tracks': [], 'totals': {}}
    many = len(scores) > 1
    for k, s in enumerate(scores):
        rows = []
        for part in PATTERN:
            if part in s['initial']:
                rows += part_report(s, part, overlap if (many and k > 0) else 0, overlap if (many and k < len(scores) - 1) else 0)
        name = s.get('direction', {}).get('name') if isinstance(s.get('direction'), dict) else None
        out['tracks'].append({'name': name or 'track %d' % (k + 1), 'phrases': s['clock']['phrases'], 'changes': sorted(rows, key=lambda r: (r['start'], r['part']))})
    tot = {}
    for t in out['tracks']:
        for r in t['changes']:
            if r['kind'] != 'pattern':
                continue
            d = tot.setdefault(r['part'], {'silent': 0, 'fading in': 0, 'rising': 0, 'steady': 0, 'shuffled_phrases': 0})
            d[r['case']] += 1; d['shuffled_phrases'] += r['shuffled_phrases']
    out['totals'] = tot
    out['fading_in'] = sum(d['fading in'] for d in tot.values()); out['rising'] = sum(d['rising'] for d in tot.values())
    out['steady'] = sum(d['steady'] for d in tot.values()); out['silent'] = sum(d['silent'] for d in tot.values())
    out['shuffled_phrases'] = sum(d['shuffled_phrases'] for d in tot.values())
    return out

def main():
    ap = argparse.ArgumentParser(); ap.add_argument('scores', nargs='+'); ap.add_argument('--overlap', type=int, default=6); ap.add_argument('--json')
    a = ap.parse_args()
    scores = [json.load(open(p)) for p in a.scores]
    r = report(scores, a.overlap)
    for t in r['tracks']:
        print('== %s (%d phrases)' % (t['name'], t['phrases']))
        for c in t['changes']:
            print('  %-9s %-5s %-9s %s -> %s  phrases %d to %d  at %.0f dB  %s%s' % (c['case'].upper(), c['part'], c['what'], c['from'], c['to'], c['start'], c['end'], c['level_db'],
                  '; '.join(c['why']), '' if c['kind'] == 'pattern' else '  [' + c['kind'] + ']'))
    print('== pattern changes by part: silent / fading in / rising / steady / phrases of shuffled pattern')
    for part, d in r['totals'].items():
        print('  %-5s %d / %d / %d / %d / %d' % (part, d['silent'], d['fading in'], d['rising'], d['steady'], d['shuffled_phrases']))
    f = lambda n, lim: 'PASS' if n <= lim else 'FLAG'
    print('  %s  pattern changes while a part is fading in: %d (limit %d)' % (f(r['fading_in'], LIMITS['fading_in_max']), r['fading_in'], LIMITS['fading_in_max']))
    print('  %s  pattern changes while a part is still rising: %d (limit %d)' % (f(r['rising'], LIMITS['rising_max']), r['rising'], LIMITS['rising_max']))
    print('  INFO  pattern changes while heard at a settled level: %d; while silent: %d; phrases with a shuffled pattern, all parts: %d' % (r['steady'], r['silent'], r['shuffled_phrases']))
    if a.json:
        json.dump(r, open(a.json, 'w'), indent=1)

if __name__ == '__main__':
    main()
