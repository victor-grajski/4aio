"""Hiss floor and pump: how much steady noise sits in the top end between the hits, and how hard it breathes with the kick.
Per phrase: the 20th percentile over time of band power (the floor between hits) in 2-6 kHz and 6-12 kHz,
against the whole mix; and the beat-folded envelope of 2-6 kHz (level late in the beat minus level just after the kick)."""
import numpy as np, soundfile as sf, sys, json
def analyse(path, bpm=132.0, phrases=None, offset=0.0):
    x, sr = sf.read(path, dtype='float32'); m = x.mean(axis=1) if x.ndim > 1 else x
    N = 2048; hop = 512; w = np.hanning(N)
    nfr = 1 + (len(m) - N) // hop
    idx = np.arange(N)[None, :] + hop * np.arange(nfr)[:, None]
    f = np.fft.rfftfreq(N, 1 / sr)
    bands = {'2-6k': (2000, 6000), '6-12k': (6000, 12000), 'all': (30, 16000)}
    P = {k: np.empty(nfr, dtype='float64') for k in bands}
    for a in range(0, nfr, 4000):
        S = np.abs(np.fft.rfft(m[idx[a:a + 4000]] * w, axis=1)) ** 2
        for k, (lo, hi) in bands.items(): P[k][a:a + 4000] = S[:, (f >= lo) & (f < hi)].sum(axis=1)
    norm = (w ** 2).sum() * N / 2
    t = (np.arange(nfr) * hop + N / 2) / sr - offset
    ph = 8 * 4 * 60 / bpm; beat = 60 / bpm
    n = phrases or int(t[-1] // ph)
    out = []
    for p in range(n):
        sel = (t >= p * ph) & (t < (p + 1) * ph)
        if sel.sum() < 50: break
        row = {'phrase': p}
        tot = 10 * np.log10(P['all'][sel].mean() / norm + 1e-14)
        row['mix_db'] = round(float(tot), 1)
        for k in ('2-6k', '6-12k'):
            v = P[k][sel] / norm
            row['floor_' + k] = round(float(10 * np.log10(np.percentile(v, 20) + 1e-14)), 1)
            row['mean_' + k] = round(float(10 * np.log10(v.mean() + 1e-14)), 1)
        # pump: fold 2-6k power on the beat, eight bins
        b = ((t[sel] % beat) / beat * 8).astype(int) % 8
        v = P['2-6k'][sel]
        fold = np.array([np.median(v[b == i]) if (b == i).any() else np.nan for i in range(8)])
        row['pump_db'] = round(float(10 * np.log10((np.nanmax(fold[3:]) + 1e-14) / (np.nanmin(fold[:3]) + 1e-14))), 1)
        out.append(row)
    return out
if __name__ == '__main__':
    for path in sys.argv[1:]:
        r = analyse(path)
        fl = np.array([x['floor_2-6k'] for x in r]); mx = np.array([x['mix_db'] for x in r]); pu = np.array([x['pump_db'] for x in r]); f2 = np.array([x['floor_6-12k'] for x in r])
        live = mx > mx.max() - 12
        print(path.split('/')[-1], 'phrases', len(r), '| floor 2-6k median %.1f dB, against the mix %.1f | floor 6-12k against the mix %.1f | pump median %.1f dB, phrases over 6 dB: %d of %d' % (np.median(fl[live]), np.median((fl - mx)[live]), np.median((f2 - mx)[live]), np.median(pu[live]), int((pu[live] > 6).sum()), int(live.sum())))
        json.dump(r, open(path + '.hiss.json', 'w'))
