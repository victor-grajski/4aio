import json, base64, numpy as np, moderngl
from PIL import Image
_j = json.load(open('/home/user/live/page2/noise.json')); NOISE = (np.frombuffer(base64.b64decode(_j['b64']), '<i2').astype('f4') * np.float32(_j['scale'])).astype('f2').tobytes()
o = json.load(open('out/preview.json')); W, H = 480, 270
ctx = moderngl.create_standalone_context(backend='egl'); prog = ctx.program(vertex_shader=o['VERT'], fragment_shader=o['FRAG'])
vao = ctx.vertex_array(prog, [(ctx.buffer(np.array([-1, -1, 3, -1, -1, 3], 'f4').tobytes()), '2f', 'p')])
noise = ctx.texture((512, 512), 3, NOISE, dtype='f2'); noise.filter = (moderngl.LINEAR, moderngl.LINEAR); noise.repeat_x = noise.repeat_y = True; noise.use(0)
prog['uNoise'].value = 0; prog['uLiquid'].value = 1; fbo = ctx.framebuffer([ctx.texture((W, H), 4)]); fbo.use(); prog['uRes'].value = (W, H); prog['uPal'].value = [tuple(c) for c in o['PAL']]; prog['uGrain'].value = (1.6, 3.0)
rows = []
for i, f in enumerate(o['frames']):
    liq = ctx.texture((480, 270), 4, open('out/liq_%d.rgba' % i, 'rb').read()); liq.filter = (moderngl.LINEAR, moderngl.LINEAR); liq.use(1)
    for k, v in f['U'].items(): prog[k].value = [tuple(x) for x in v] if isinstance(v[0], list) else tuple(v)
    row = []
    for m in (0.85, 0.7, 0.5, 0.3, 0.15):
        prog['uMix'].value = (m, f['mask'][0], f['mask'][1], 1.0); vao.render(moderngl.TRIANGLES, 3)
        row.append(np.frombuffer(fbo.read(components=3), 'u1').reshape(H, W, 3)[::-1])
    rows.append(np.concatenate(row, 1))
sheet = np.concatenate(rows, 0); Image.fromarray(sheet).resize((sheet.shape[1] // 2, sheet.shape[0] // 2), Image.LANCZOS).save('out/sheet.png')
print(sheet.shape, [round(f['t']) for f in o['frames']])
