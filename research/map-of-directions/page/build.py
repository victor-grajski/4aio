#!/usr/bin/env python3
"""Builds page/site/ (index.html + media/) for Direction map 01 from out/. Run from /home/user/map."""
import json, os, shutil, subprocess, html, sys
from PIL import Image
sys.path.insert(0, 'page')
from content import PICS, SOUNDS, TEXTURES, PAIR, PAIR_WHY, ROUTE, REGIONS_EMPTY, REGIONS_UNSKETCHED, BLEND_SHOW, INTRO, FINDINGS
SITE = 'page/site'; MED = SITE + '/media'
os.makedirs(MED, exist_ok=True)
E = html.escape
def jpg(src, dst, size=None, q=84):
    im = Image.open(src).convert('RGB')
    if size: im = im.resize(size, Image.LANCZOS)
    im.save(dst, quality=q, optimize=True)
M = {}
for k in PICS:
    o = 'out/' + k
    M[k] = json.load(open(o + '/measure.json'))
    shutil.copyfile(o + ('/clip_page.mp4' if os.path.exists(o + '/clip_page.mp4') else '/clip.mp4'), '%s/%s.mp4' % (MED, k))
    jpg(o + '/still_24.png', '%s/%s_thumb.jpg' % (MED, k), (320, 180), 80)
    jpg(o + '/still_56.png', '%s/%s_poster.jpg' % (MED, k), None, 86)
    ims = [Image.open('%s/still_%s.png' % (o, t)).convert('RGB').resize((320, 180), Image.LANCZOS) for t in ('06', '24', '43', '56')]
    s = Image.new('RGB', (1280 + 18, 180), (11, 13, 16))
    for i, im in enumerate(ims): s.paste(im, (i * 326, 0))
    s.save('%s/%s_strip.jpg' % (MED, k), quality=82, optimize=True)
SM = {}
for k in SOUNDS:
    SM[k] = (json.load(open('out/%s/measure.json' % k)), json.load(open('out/%s/measure_groove.json' % k)))
    jpg('out/%s/spectrogram.png' % k, '%s/%s_spec.jpg' % (MED, k), (1276, 300), 78)
for f in os.listdir('page/media'):
    if f.endswith('.mp3'): shutil.copyfile('page/media/' + f, MED + '/' + f)
B = json.load(open('out/blends.json'))
for spec in BLEND_SHOW:
    f = '%s__%s__%s__%d.jpg' % tuple(spec[:4]); shutil.copyfile('out/blends/' + f, MED + '/blend_' + f)

def n(k): return PICS[k]['name']
# ---------------------------------------------------------------- scatter maps (SVG)
def scatter(xkey, ykey, xlab, ylab, xr, yr, title):
    W, H, L, R, T, Bm = 560, 400, 58, 16, 34, 46
    def X(v): return L + (v - xr[0]) / (xr[1] - xr[0]) * (W - L - R)
    def Y(v): return H - Bm - (v - yr[0]) / (yr[1] - yr[0]) * (H - T - Bm)
    o = ['<svg viewBox="0 0 %d %d" role="img" aria-label="%s">' % (W, H, E(title))]
    o.append('<text x="%d" y="18" class="st">%s</text>' % (L, E(title)))
    o.append('<rect x="%d" y="%d" width="%d" height="%d" class="sp"/>' % (L, T, W - L - R, H - T - Bm))
    for i in range(5):
        xv = xr[0] + (xr[1] - xr[0]) * i / 4; yv = yr[0] + (yr[1] - yr[0]) * i / 4
        o.append('<text x="%.0f" y="%d" class="sn" text-anchor="middle">%s</text>' % (X(xv), H - Bm + 15, ('%.2f' % xv) if xr[1] < 2 else ('%.0f' % xv)))
        o.append('<text x="%d" y="%.0f" class="sn" text-anchor="end">%s</text>' % (L - 6, Y(yv) + 4, ('%.2f' % yv) if yr[1] < 2 else ('%.0f' % yv)))
        o.append('<line x1="%.0f" y1="%d" x2="%.0f" y2="%d" class="sg"/>' % (X(xv), T, X(xv), H - Bm))
        o.append('<line x1="%d" y1="%.0f" x2="%d" y2="%.0f" class="sg"/>' % (L, Y(yv), W - R, Y(yv)))
    o.append('<text x="%d" y="%d" class="sl" text-anchor="middle">%s</text>' % ((L + W - R) / 2, H - 8, E(xlab)))
    o.append('<text transform="translate(14 %d) rotate(-90)" class="sl" text-anchor="middle">%s</text>' % ((T + H - Bm) / 2, E(ylab)))
    for k in PICS:
        def get(key):
            v = M[k]
            for p in key.split('/'): v = v[p]
            return v[0] if isinstance(v, list) else v
        x, y = X(get(xkey)), Y(get(ykey)); tw, th = 72, 40.5
        o.append('<image href="media/%s_thumb.jpg" x="%.1f" y="%.1f" width="%s" height="%s" preserveAspectRatio="xMidYMid slice"/>' % (k, x - tw / 2, y - th / 2, tw, th))
        o.append('<rect x="%.1f" y="%.1f" width="%s" height="%s" class="sf"/>' % (x - tw / 2, y - th / 2, tw, th))
        o.append('<text x="%.1f" y="%.1f" class="sk" text-anchor="middle">%s</text>' % (x, y + th / 2 + 11, E(n(k))))
    o.append('</svg>'); return '\n'.join(o)
mapA = scatter('change_at_lag/0.25 s', 'spatial_centroid_cycles_per_width', 'pace: how much the picture changes in a quarter second', 'grain: cycles of detail across the width', (0.0, 0.08), (0, 30), 'Slow and broad at bottom left, quick and fine at top right')
mapB = scatter('brightness_mean', 'colourfulness', 'brightness: mean over the clip (0 black, 1 white)', 'colour: how saturated and varied', (0.0, 0.36), (0.0, 0.36), 'Dark and plain at bottom left, lit and coloured at top right')

# ---------------------------------------------------------------- pieces of HTML
def pic_cards():
    o = []
    for k, p in PICS.items():
        m = M[k]
        o.append('''<article class="card" id="%s"><header><h3>%s</h3><span class="tag %s">%s</span></header>
<img class="strip" src="media/%s_strip.jpg" alt="Four stills of %s at 6, 24, 43 and 56 seconds" loading="lazy" width="1298" height="180">
<p>%s</p>
<dl class="kv"><div><dt>Texture curve</dt><dd>%s</dd></div><div><dt>Tension curve</dt><dd>%s</dd></div><div><dt>Colour</dt><dd>%s</dd></div><div><dt>How it is made</dt><dd>%s</dd></div></dl>
<p class="num">brightness %.2f (%.2f to %.2f) &middot; colour %.2f &middot; grain %.0f cycles &middot; change in a quarter second %.3f &middot; whole picture wobble %.2f%%</p>
</article>''' % (k, E(p['name']), 'ok' if p['done'] else 'draft', 'finished by its agent' if p['done'] else 'draft, agent cut off', k, E(p['name']), E(p['what']), E(p['tex']), E(p['tension']), E(p['colour']), E(p['made']),
                 m['brightness_mean'], m['brightness_min_max'][0], m['brightness_min_max'][1], m['colourfulness'], m['spatial_centroid_cycles_per_width'], m['change_at_lag']['0.25 s'], m['flicker_global_pct']))
    return '\n'.join(o)
def pic_table():
    o = ['<table><thead><tr><th>Direction</th><th>Material</th><th>Figure, field or place</th><th>Depth</th><th>Order</th><th>Made from</th></tr></thead><tbody>']
    for k, p in PICS.items(): o.append('<tr><th>%s</th><td>%s</td><td>%s</td><td>%s</td><td>%s</td><td>%s</td></tr>' % tuple(E(x) for x in (p['name'], p['material'], p['kind'], p['depth'], p['order'], p['source'])))
    o.append('</tbody></table>'); return '\n'.join(o)
def sound_cards():
    o = []
    for k, s in SOUNDS.items():
        m, g = SM[k]; d = g['band_vs_reference_db']
        vals = list(d.values()) if isinstance(d, dict) else list(d)
        o.append('''<article class="card"><header><h3>%s</h3><span class="tag %s">%s</span></header>
<img class="spec" src="media/%s_spec.jpg" alt="Spectrogram of %s, 64 seconds, low notes at the bottom" loading="lazy" width="1276" height="300">
<p>%s</p>
<dl class="kv"><div><dt>Low end</dt><dd>%s</dd></div><div><dt>Turns against the bar</dt><dd>%s</dd></div><div><dt>Top</dt><dd>%s</dd></div><div><dt>Texture</dt><dd>%s</dd></div></dl>
<p class="num">%s BPM in %s &middot; %.1f LUFS &middot; true peak %.1f dB &middot; against proof 02 by band, low to high: %s dB</p>
</article>''' % (E(s['name']), 'draft', E(s['status']), k, E(s['name']), E(s['what']), E(s['low']), E(s['cycle']), E(s['top']), E(s['tex']), s['bpm'], s['key'],
                 m['lufs'], m['true_peak_dbfs'], ', '.join('%+.1f' % v for v in vals)))
    return '\n'.join(o)
def tex_rows():
    o = []
    for k, t in TEXTURES.items():
        o.append('<tr><th>%s</th><td>%s</td><td>%s</td><td class="btns"><button class="tx" data-src="media/tx_%s_solo.mp3">alone</button><button class="tx" data-src="media/tx_%s_bed.mp3">over a plain bed</button></td></tr>' % (E(t['name']), E(t['what']), E(t['fits']), k, k))
    return '\n'.join(o)
def pair_table():
    o = ['<table class="pair"><thead><tr><th></th>' + ''.join('<th>%s</th>' % E(s['name']) for s in SOUNDS.values()) + '</tr></thead><tbody>']
    for k in PICS:
        o.append('<tr><th>%s</th>' % E(n(k)) + ''.join('<td class="p%d"><button class="try" data-pic="%s" data-snd="%s">%s</button></td>' % (PAIR[k].get(s, 0), k, s, {2: 'first pick', 1: 'second', 0: 'try'}[PAIR[k].get(s, 0)]) for s in SOUNDS) + '</tr>')
    o.append('</tbody></table>'); return '\n'.join(o)
def best(a, b):
    r = B.get(a + '+' + b) or B.get(b + '+' + a); w = max(('crossfade', 'screen', 'mask'), key=lambda w: r[w]['both']); return r, w
def blend_matrix():
    ks = list(PICS)
    o = ['<table class="bm"><thead><tr><th></th>' + ''.join('<th>%s</th>' % E(n(k)) for k in ks) + '</tr></thead><tbody>']
    for a in ks:
        row = ['<tr><th>%s</th>' % E(n(a))]
        for b in ks:
            if a == b: row.append('<td class="self"></td>'); continue
            r, w = best(a, b); v = r['screen']['both']
            row.append('<td style="background:rgba(224,164,88,%.2f)" title="crossfade %.2f, two lights %.2f, matte %.2f">%.2f</td>' % (max(0, min(1, (v - 0.2) / 0.6)) * 0.75, r['crossfade']['both'], r['screen']['both'], r['mask']['both'], v))
        o.append(''.join(row) + '</tr>')
    o.append('</tbody></table>'); return '\n'.join(o)
def blend_figs():
    o = []
    words = {'crossfade': 'half and half', 'screen': 'as two lights on one wall', 'mask': 'the second grows through the first', 'inside': 'the first shown only inside the light of the second'}
    for a, b, way, t, cap in BLEND_SHOW:
        fwd = (a + '+' + b) in B; r = B[a + '+' + b] if fwd else B[b + '+' + a]
        key = way if way != 'inside' else ('a_inside_b' if fwd else 'b_inside_a')
        o.append('<figure><img src="media/blend_%s__%s__%s__%d.jpg" alt="%s blended with %s" loading="lazy" width="640" height="360"><figcaption><b>%s with %s</b>, %s. %s <span class="num">score %.2f</span></figcaption></figure>' % (a, b, way, t, E(n(a)), E(n(b)), E(n(a)), E(n(b)), words[way], E(cap), r[key]['both']))
    return '\n'.join(o)
def ul(items): return '<ul>' + ''.join('<li>%s</li>' % x for x in items) + '</ul>'
def route():
    o = ['<ol class="route">']
    for i, (p, s, tx, why) in enumerate(ROUTE):
        o.append('<li><img src="media/%s_thumb.jpg" alt="" width="160" height="90" loading="lazy"><div><b>%s</b> with <b>%s</b>, %s on the third deck. %s <button class="try" data-pic="%s" data-snd="%s">play this pair</button></div></li>' % (p, E(n(p)), E(SOUNDS[s]['name']), E(tx), E(why), p, s))
        if i < len(ROUTE) - 1:
            q = ROUTE[i + 1][0]; r, w = best(p, q); o.append('<li class="bridge">into the next: two lights score %.2f, half and half %.2f</li>' % (r['screen']['both'], r['crossfade']['both']))
    o.append('</ol>'); return '\n'.join(o)

DATA = {'pics': {k: {'name': p['name']} for k, p in PICS.items()}, 'sounds': {k: {'name': s['name'], 'bpm': s['bpm']} for k, s in SOUNDS.items()}, 'tex': {k: t['name'] for k, t in TEXTURES.items()}}
FL = json.load(open('out/flash.json'))
g5 = [v['screen']['both'] for k, v in B.items() if 'v5_growth' in k]
cyc = [m['spatial_centroid_cycles_per_width'] for m in M.values()]; pace = [m['change_at_lag']['0.25 s'] for m in M.values()]
def sc(a, b): return (B.get(a + '+' + b) or B[b + '+' + a])['screen']['both']
FINDINGS = [
 '<b>The pictures diverged for real.</b> Two are places, one is a figure, five are fields. Measured grain runs from %.0f to %.0f cycles across the width and pace differs by a factor of %.0f.' % (min(cyc), max(cyc), max(pace) / min(pace)),
 '<b>A figure or a place plus a field blends. Field on field crowds.</b> That is my eye on twelve blend stills. The edge score agrees that Lattice, Body and Trails are good partners (%.2f to %.2f with each other) and disagrees on Liquid with Interference, which it rates highest (%.2f) and I find the most crowded.' % (min(sc('v6_lattice', 'v7_body'), sc('v6_lattice', 'v8_trails'), sc('v7_body', 'v8_trails')), max(sc('v6_lattice', 'v7_body'), sc('v6_lattice', 'v8_trails'), sc('v7_body', 'v8_trails')), sc('v1_liquid', 'v2_interference')),
 '<b>Growth is the strongest single picture and the worst equal partner.</b> Its fine detail covers whatever it meets (scores %.2f to %.2f). It works as a skin inside another picture\'s shape.' % (min(g5), max(g5)),
 '<b>Two pictures sit nearer a sensory limit than the rest.</b> By a conservative flash count, at the worst second %.0f%% of the frame in Interference and %.0f%% in Particles has points swinging three or more times. The common limit is a quarter of the frame. Interference is also made of fine parallel lines. The other six stay at %.1f%% or under.' % (FL['v2_interference'][0] * 100, FL['v3_particles'][0] * 100, max(v[0] for k, v in FL.items() if k not in ('v2_interference', 'v3_particles')) * 100),
 '<b>The sound stayed close, as you asked.</b> Four dialects at 128 to 134 BPM, each within about 4 dB of proof 02 in overall balance, differing in how the low end is built.',
 '<b>Nobody has watched or heard any of it.</b> Everything was measured, and I looked at stills. Six of the eight pictures and all four dialects are first drafts, because the usage limit stopped most of the agents partway.',
]
tpl = open('page/template.html').read()
rep = {'INTRO': INTRO, 'FINDINGS': ul(FINDINGS), 'MAP_A': mapA, 'MAP_B': mapB, 'PIC_TABLE': pic_table(), 'PIC_CARDS': pic_cards(), 'SOUND_CARDS': sound_cards(), 'TEX_ROWS': tex_rows(), 'PAIR_TABLE': pair_table(),
       'PAIR_WHY': ul(PAIR_WHY), 'BLEND_MATRIX': blend_matrix(), 'BLEND_FIGS': blend_figs(), 'ROUTE': route(), 'REGIONS_EMPTY': ul(REGIONS_EMPTY), 'REGIONS_UNSKETCHED': ul(REGIONS_UNSKETCHED), 'DATA': json.dumps(DATA),
       'PIC_BTNS': ''.join('<button class="pk" data-pic="%s"><img src="media/%s_thumb.jpg" alt="" width="160" height="90"><span>%s</span></button>' % (k, k, E(p['name'])) for k, p in PICS.items()),
       'SND_BTNS': ''.join('<button class="sk2" data-snd="%s">%s<small>%s BPM</small></button>' % (k, E(s['name']), s['bpm']) for k, s in SOUNDS.items()) + '<button class="sk2" data-snd="">Silence<small>picture only</small></button>',
       'DECK_OPTS': '<option value="">nothing</option>' + ''.join('<option value="%s">%s</option>' % (k, E(t['name'])) for k, t in TEXTURES.items())}
for k, v in rep.items(): tpl = tpl.replace('{{%s}}' % k, v)
assert '{{' not in tpl, tpl[tpl.index('{{'):][:60]
open(SITE + '/index.html', 'w').write(tpl)
tot = sum(os.path.getsize(os.path.join(MED, f)) for f in os.listdir(MED))
print('site built:', len(os.listdir(MED)), 'media files,', round(tot / 1e6, 1), 'MB; html', len(tpl))
