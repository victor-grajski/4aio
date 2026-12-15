# Compares the Light and fog shader (run offscreen on a software graphics chip) with the direction map's own
# Python frames, at the draft's haze grid size so nothing is resampled. Grain is switched off on both sides.
import sys, json, base64, subprocess, importlib.util, numpy as np, moderngl
from PIL import Image
_j = json.load(open('/home/user/live/page2/noise.json')); NOISE = (np.frombuffer(base64.b64decode(_j['b64']), '<i2').astype('f4') * np.float32(_j['scale'])).astype('f2').tobytes()
R = '/mnt/project-files/research/map-of-directions/'
def load(name, path):
    spec = importlib.util.spec_from_file_location(name, path); m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m); return m
lf = load('lf', R + 'directions/v4_lightfog/direction.py'); arc = load('arc', R + 'kit/arc.py')
W, H = 320, 180
class NoGrain:
    def random(self, shape, dtype=np.float32): return np.full(shape, 0.5, dtype)
d = lf.Direction(W, H, seed=1); d.rng = NoGrain()
cases = []
for t in [6.0, 24.0, 43.0, 56.0, 13.3, 31.7, 47.0, 49.5, 61.0]:
    s = arc.arc(t); cases.append((t, {k: s[k] for k in ('low', 'top', 'tex', 'tension')}, None))
# an afterglow (the slow follower still high after tension dropped), a long way into a set, and the corners
cases.append((51.0, dict(low=.9, top=.7, tex=.5, tension=.22), .85))
cases.append((7234.56, dict(low=.8, top=.6, tex=.4, tension=.45), None))
cases.append((10801.2, dict(low=.2, top=.3, tex=.9, tension=1.0), None))
cases.append((333.3, dict(low=1, top=1, tex=1, tension=0), None))
cases.append((95.0, dict(low=0, top=0, tex=0, tension=.3), None))
ref, sts = [], []
for t, s, tslow in cases:
    d.st = None
    if tslow is not None: d.st = dict(s); d.st['tslow'] = tslow
    ref.append(d.frame(t, s)); sts.append({'t': t, 'st': {k: float(v) for k, v in d.st.items()}})
out = json.loads(subprocess.run(['node', 'dump.js'], input=json.dumps(sts), capture_output=True, text=True, check=True).stdout)
ctx = moderngl.create_standalone_context(backend='egl')
print('renderer:', ctx.info['GL_RENDERER'])
prog = ctx.program(vertex_shader=out['VERT'], fragment_shader=out['FRAG'])
vao = ctx.vertex_array(prog, [(ctx.buffer(np.array([-1, -1, 3, -1, -1, 3], 'f4').tobytes()), '2f', 'p')])
noise = ctx.texture((512, 512), 3, NOISE, dtype='f2')
noise.filter = (moderngl.LINEAR, moderngl.LINEAR); noise.repeat_x = noise.repeat_y = True; noise.use(0)
liq = ctx.texture((1, 1), 4, bytes([255, 0, 255, 255])); liq.use(1)
prog['uNoise'].value = 0; prog['uLiquid'].value = 1
fbo = ctx.framebuffer([ctx.texture((W, H), 4, dtype='f4')]); fbo.use()
prog['uRes'].value = (W, H); prog['uPal'].value = [tuple(c) for c in out['PAL']]
prog['uMix'].value = (1.0, 0.0, 0.0, 1.0); prog['uGrain'].value = (0.0, 0.0)
worst = 0
for i, (U, (t, s, tslow)) in enumerate(zip(out['U'], cases)):
    for k, v in U.items():
        if k in prog: prog[k].value = [tuple(x) for x in v] if isinstance(v[0], list) else tuple(v)
    vao.render(moderngl.TRIANGLES, 3)
    img = np.frombuffer(fbo.read(components=3, dtype='f4'), 'f4').reshape(H, W, 3)[::-1]
    diff = np.abs(img - ref[i]) * 255
    worst = max(worst, diff.max())
    print('t=%8.2f low=%.2f top=%.2f tex=%.2f ten=%.2f  max diff %.3f/255  mean %.4f  over 1.0: %d px  ref mean %.3f' % (t, s['low'], s['top'], s['tex'], s['tension'], diff.max(), diff.mean(), int((diff.max(-1) > 1).sum()), ref[i].mean()))
    if len(sys.argv) > 1 and i < 5:
        Image.fromarray(np.concatenate([np.clip(ref[i], 0, 1), np.clip(img, 0, 1)], 1).__mul__(255).round().astype('u1')).save('%s/cmp_%02d.png' % (sys.argv[1], i))
print('worst %.3f/255' % worst)
