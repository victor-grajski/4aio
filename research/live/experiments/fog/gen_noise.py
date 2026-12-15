# Writes the noise the Light and fog shader reads (same numbers the direction map's draft makes for seed 1)
# and prints the per-slab offsets. Reads the map thread's direction.py; changes nothing there.
import sys, json, importlib.util, numpy as np
src = '/mnt/project-files/research/map-of-directions/directions/v4_lightfog/direction.py'
spec = importlib.util.spec_from_file_location('lf', src); lf = importlib.util.module_from_spec(spec); spec.loader.exec_module(lf)
d = lf.Direction(320, 180, seed=1)
import base64
tex = np.stack([d.tA, d.tB, d.tC], -1)
print('range', float(tex.min()), float(tex.max()), tex.shape)
SCALE = 4.0 / 32767
q = np.clip(np.round(tex / SCALE), -32767, 32767).astype('<i2')
print('largest rounding error', float(np.abs(q * SCALE - tex).max()))
json.dump({'n': 512, 'fields': 'billows, smooth warp field, finer threads; three values per point, row by row', 'scale': SCALE, 'b64': base64.b64encode(q.tobytes()).decode()}, open(sys.argv[1], 'w'))
print(json.dumps([[round(float(v), 7) for v in row] for row in d.off]))
