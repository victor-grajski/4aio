#!/usr/bin/env python3
"""A picture of a sound, for makers who cannot hear. usage: python3 spectrogram.py file.wav out.png
Log frequency 30 Hz..16 kHz bottom to top, time left to right (about 20 px a second), brightness = level over a 70 dB range.
Thin white ticks along the bottom every 4 seconds. Read it with the image viewer."""
import sys, os, subprocess
import numpy as np
from PIL import Image
SR = 44100
def main(path, out):
    x = np.frombuffer(subprocess.run(['ffmpeg', '-hide_banner', '-loglevel', 'error', '-i', path, '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True, check=True).stdout, np.float32).astype(np.float64)
    win = 8192; hop = SR // 20; n = max(1, (len(x) - win) // hop); w = np.hanning(win)
    fr = np.fft.rfftfreq(win, 1 / SR); edges = np.geomspace(30, 16000, 241); S = np.zeros((240, n))
    for i in range(n):
        p = np.abs(np.fft.rfft(x[i * hop:i * hop + win] * w)) ** 2
        cs = np.concatenate([[0], np.cumsum(p)]); idx = np.searchsorted(fr, edges)
        S[:, i] = (cs[np.maximum(idx[1:], idx[:-1] + 1)] - cs[idx[:-1]])
    D = 10 * np.log10(S + 1e-12); D = np.clip((D - D.max() + 70) / 70, 0, 1)[::-1]
    img = np.stack([D ** 1.2, D ** 0.8 * 0.9, D ** 0.5 * 0.6], -1)
    for s in range(0, n, 80): img[-6:, s, :] = 1
    Image.fromarray((img * 255).astype(np.uint8)).resize((n, 480), Image.NEAREST).save(out); print('wrote', out, 'size', n, 'x 480; rows from top: 16 kHz .. 30 Hz; 110 Hz is about %d px from the bottom, 1 kHz about %d' % (int(480 * np.log(110 / 30) / np.log(16000 / 30)), int(480 * np.log(1000 / 30) / np.log(16000 / 30))))
if __name__ == '__main__': main(sys.argv[1], sys.argv[2])
