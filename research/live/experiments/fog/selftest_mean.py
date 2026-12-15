# what the page's self test frame should read: mean of the 8-bit frame at 64x36, t=24
import json, base64, subprocess, numpy as np, moderngl
_j = json.load(open('/home/user/live/page2/noise.json')); NOISE = (np.frombuffer(base64.b64decode(_j['b64']), '<i2').astype('f4') * np.float32(_j['scale'])).astype('f2').tobytes()
st = dict(low=0.83, top=0.65, tex=0.63, tension=0.48, tslow=0.48)
out = json.loads(subprocess.run(['node', 'dump.js'], input=json.dumps([{'t': 24, 'st': st}]), capture_output=True, text=True, check=True).stdout)
ctx = moderngl.create_standalone_context(backend='egl'); prog = ctx.program(vertex_shader=out['VERT'], fragment_shader=out['FRAG'])
vao = ctx.vertex_array(prog, [(ctx.buffer(np.array([-1, -1, 3, -1, -1, 3], 'f4').tobytes()), '2f', 'p')])
noise = ctx.texture((512, 512), 3, NOISE, dtype='f2'); noise.filter = (moderngl.LINEAR, moderngl.LINEAR); noise.repeat_x = noise.repeat_y = True; noise.use(0)
liq = ctx.texture((1, 1), 4, bytes([0, 0, 0, 255])); liq.use(1); prog['uNoise'].value = 0; prog['uLiquid'].value = 1
for W, H in [(64, 36), (1280, 720)]:
    fbo = ctx.framebuffer([ctx.texture((W, H), 4)]); fbo.use(); prog['uRes'].value = (W, H); prog['uPal'].value = [tuple(c) for c in out['PAL']]
    prog['uMix'].value = (1.0, 0.0, 0.0, 1.0); prog['uGrain'].value = (0.0, 0.0)
    for k, v in out['U'][0].items(): prog[k].value = [tuple(x) for x in v] if isinstance(v[0], list) else tuple(v)
    import time; t0 = time.time(); vao.render(moderngl.TRIANGLES, 3); a = np.frombuffer(fbo.read(components=3), 'u1'); print(W, H, 'mean', a.mean(), 'render+read s', round(time.time() - t0, 2))
