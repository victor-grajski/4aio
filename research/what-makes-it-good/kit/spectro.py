#!/usr/bin/env python3
"""spectro.py: pictures of a track for a vision model to read. usage: python3 spectro.py track.wav outdir label
Writes label_overview.png (whole track) and label_zoom1..4.png (30 s each at 20/40/60/80 % of the track).
Mel scale 30 Hz .. 16 kHz, 70 dB range, brighter = louder. Needs librosa and matplotlib."""
import sys, os
import numpy as np, librosa, matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
path, outdir, label = sys.argv[1:4]
y, sr = librosa.load(path, sr=32000, mono=True)
S = librosa.feature.melspectrogram(y=y, sr=sr, n_fft=4096, hop_length=512, n_mels=160, fmin=30, fmax=16000, power=2)
D = librosa.power_to_db(S, ref=S.max(), top_db=70)
dur = len(y) / sr
fr = librosa.mel_frequencies(n_mels=160, fmin=30, fmax=16000)
ticks = [40, 60, 100, 200, 400, 800, 1600, 3200, 6400, 12800]
def draw(t0, t1, fn, w):
    a, b = int(t0 * sr / 512), int(t1 * sr / 512)
    fig, ax = plt.subplots(figsize=(w, 6), dpi=110)
    ax.imshow(D[:, a:b], origin='lower', aspect='auto', cmap='magma', extent=[t0, t1, 0, 160], vmin=-70, vmax=0)
    ax.set_yticks([int(np.argmin(np.abs(fr - f))) for f in ticks]); ax.set_yticklabels([str(f) for f in ticks])
    ax.set_xlabel('seconds'); ax.set_ylabel('Hz'); ax.set_title(f'Track {label}  {t0:.0f} to {t1:.0f} s of {dur:.0f} s')
    fig.tight_layout(); fig.savefig(os.path.join(outdir, fn)); plt.close(fig)
os.makedirs(outdir, exist_ok=True)
draw(0, dur, f'{label}_overview.png', 17)
for i, f in enumerate((0.2, 0.4, 0.6, 0.8)):
    t0 = max(0, dur * f - 15); draw(t0, t0 + 30, f'{label}_zoom{i + 1}.png', 14)
print('wrote', label)
