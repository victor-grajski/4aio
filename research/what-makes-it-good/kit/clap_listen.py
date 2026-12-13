#!/usr/bin/env python3
"""clap_listen.py: ask an open audio-and-text model (LAION CLAP, music checkpoint) what it hears, locally on CPU.

usage: python3 clap_listen.py out.json name1=track1.wav name2=track2.wav ...

CLAP places 10-second pieces of sound and short texts in one space; the score is how close a piece of the track
sits to each text. It cannot write sentences. This script scores each 10-second window against a fixed list of
descriptions, so the answers of two tracks can be compared. Needs: torch, transformers, the model weights.
"""
import sys, json, subprocess
import numpy as np
import torch
from transformers import ClapModel, ClapProcessor

MODEL = 'laion/larger_clap_music'
PROMPTS = {
    # what kind of music
    'hypnotic techno': 'hypnotic techno',
    'deep dark techno, rumbling kick': 'deep dark techno with a rumbling kick drum and sub bass',
    'minimal techno': 'minimal techno',
    'melodic techno, lead melody': 'melodic techno with a synthesizer lead melody',
    'trance': 'uplifting trance music',
    'house with vocals': 'house music with vocals',
    'ambient drone, no drums': 'ambient drone music without drums',
    'rock band': 'a rock band with guitars and drums',
    # what he said about it
    'prominent synth riff': 'a prominent repeating synthesizer riff',
    'subtle background texture': 'a subtle quiet texture in the background',
    'heavy sub bass': 'heavy sub bass',
    'thin, no bass': 'thin sound with no bass',
    'bright hi-hats': 'bright hi-hats and cymbals',
    'dark, muffled': 'dark muffled sound',
    'reverb, large space': 'a large reverberant space',
    'repetitive, hypnotic': 'repetitive and hypnotic',
    'busy, changing': 'busy music that changes a lot',
}
SR = 48000


def read(path):
    cmd = ['ffmpeg', '-hide_banner', '-loglevel', 'error', '-i', path, '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-']
    return np.frombuffer(subprocess.run(cmd, capture_output=True, check=True).stdout, np.float32)


def main():
    out_path = sys.argv[1]
    tracks = dict(a.split('=', 1) for a in sys.argv[2:])
    proc = ClapProcessor.from_pretrained(MODEL)
    model = ClapModel.from_pretrained(MODEL).eval()
    keys = list(PROMPTS)
    with torch.no_grad():
        ti = proc(text=[PROMPTS[k] for k in keys], return_tensors='pt', padding=True)
        T = model.get_text_features(**ti)
        T = getattr(T, 'pooler_output', T)
        T = T / T.norm(dim=-1, keepdim=True)
    res = {'model': MODEL, 'prompts': PROMPTS, 'tracks': {}}
    for name, path in tracks.items():
        x = read(path)
        win, hop = SR * 10, SR * 10
        rows, emb = [], []
        for a in range(0, len(x) - win + 1, hop):
            with torch.no_grad():
                ai = proc(audios=[x[a:a + win]], sampling_rate=SR, return_tensors='pt')
                A = model.get_audio_features(**ai)
                A = getattr(A, 'pooler_output', A)
                A = A / A.norm(dim=-1, keepdim=True)
            rows.append((A @ T.T)[0].numpy().tolist()); emb.append(A[0].numpy())
        S = np.array(rows); Eb = np.array(emb)
        # self-similarity over time: how alike are windows 10 s, 60 s and 240 s apart
        def lag(k):
            return float(np.mean([(Eb[i] * Eb[i + k]).sum() for i in range(len(Eb) - k)])) if len(Eb) > k else None
        res['tracks'][name] = {'windows': len(S), 'mean': {k: round(float(S[:, i].mean()), 3) for i, k in enumerate(keys)},
                               'by_window': {k: [round(float(v), 3) for v in S[:, i]] for i, k in enumerate(keys)},
                               'window_similarity': {'10s': lag(1), '60s': lag(6), '240s': lag(24)}}
        print(name, 'windows', len(S))
    json.dump(res, open(out_path, 'w'), indent=1)
    # a short table
    names = list(tracks)
    print('prompt'.ljust(34), *[n.ljust(10) for n in names])
    for k in keys:
        print(k.ljust(34), *[('%.3f' % res['tracks'][n]['mean'][k]).ljust(10) for n in names])


if __name__ == '__main__':
    main()
