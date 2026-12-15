#!/usr/bin/env python3
"""sweep.py: hear moving bands of noise (a whoosh, a riser, a tide) in any audio file, without a score.
usage: python3 sweep.py track.wav [--bpm 132] [--json out]
Idea: inside each bar, take the quietest fifth of the frames at every frequency. Drum hits and plucked notes fall
away and what is left is the sustained layer (pads, drones, noise beds). A pad or drone keeps the same colour from
bar to bar; a sweep moves. So per bar we take the centre of that layer between 300 Hz and 8 kHz (in octaves) and
its level against the whole mix, and per 8-bar phrase how far the centre travels.
Needs numpy and librosa. Experimental: tuned and tested on Swarm mix 01 only."""
import sys, json, argparse, numpy as np, librosa

def analyse(path, bpm=132.0, sr=22050):
    y, _ = librosa.load(path, sr=sr, mono=True)
    hop, nfft = 512, 2048
    S = np.abs(librosa.stft(y, n_fft=nfft, hop_length=hop)) ** 2
    fr = librosa.fft_frequencies(sr=sr, n_fft=nfft)
    band = (fr >= 300) & (fr <= 8000); lf = np.log2(fr[band])
    bar = 240.0 / bpm * sr / hop
    nb = int(S.shape[1] / bar)
    cen, lvl = np.zeros(nb), np.zeros(nb)
    for b in range(nb):
        X = S[:, int(b * bar):int((b + 1) * bar)]
        floor = np.percentile(X[band], 20, axis=0 * 0 + 1)
        tot = X.mean(axis=1).sum() + 1e-20
        cen[b] = (floor * lf).sum() / (floor.sum() + 1e-20)
        lvl[b] = 10 * np.log10(floor.sum() / tot + 1e-20)
    nph = nb // 8
    travel = np.array([np.ptp(cen[p * 8:(p + 1) * 8]) for p in range(nph)])          # octaves the centre moves inside a phrase
    step = np.array([np.median(np.abs(np.diff(cen[p * 8:(p + 1) * 8]))) for p in range(nph)])
    level = np.array([np.median(lvl[p * 8:(p + 1) * 8]) for p in range(nph)])
    return {'bars': nb, 'phrases': nph, 'centre_oct': cen.round(3).tolist(), 'layer_db': lvl.round(1).tolist(),
            'travel_oct': travel.round(3).tolist(), 'step_oct': step.round(3).tolist(), 'layer_level_db': level.round(1).tolist()}

if __name__ == '__main__':
    ap = argparse.ArgumentParser(); ap.add_argument('track'); ap.add_argument('--bpm', type=float, default=132.0); ap.add_argument('--json')
    a = ap.parse_args(); r = analyse(a.track, a.bpm)
    t = np.array(r['travel_oct'])
    print('phrases %d; centre of the sustained layer travels (octaves per phrase): median %.2f, 90th pct %.2f' % (r['phrases'], np.median(t), np.percentile(t, 90)))
    print('phrases with travel above 0.5 octave: %d of %d (%.0f%%)' % ((t > 0.5).sum(), len(t), 100 * (t > 0.5).mean()))
    if a.json: json.dump(r, open(a.json, 'w'))
