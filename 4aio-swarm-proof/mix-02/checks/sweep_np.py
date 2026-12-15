# numpy-only version of the research kit's sweep idea: quietest fifth of each bar per frequency = sustained layer;
# how far its centre (300 Hz to 8 kHz, in octaves) travels inside each 8-bar phrase.
import sys, numpy as np
def analyse(path, bpm=132.0, sr=22050):
    y=np.fromfile(path,dtype=np.float32); hop,nfft=512,2048
    n=1+(len(y)-nfft)//hop; win=np.hanning(nfft).astype(np.float32)
    fr=np.fft.rfftfreq(nfft,1/sr); band=(fr>=300)&(fr<=8000); lf=np.log2(fr[band])
    bar=240.0/bpm*sr/hop; nb=int(n/bar); cen=np.zeros(nb); lvl=np.zeros(nb)
    for b in range(nb):
        i0,i1=int(b*bar),int((b+1)*bar)
        idx=np.arange(i0,i1)[:,None]*hop+np.arange(nfft)[None,:]
        X=(np.abs(np.fft.rfft(y[idx]*win,axis=1))**2).T
        floor=np.percentile(X[band],20,axis=1); tot=X.mean(axis=1).sum()+1e-20
        cen[b]=(floor*lf).sum()/(floor.sum()+1e-20); lvl[b]=10*np.log10(floor.sum()/tot+1e-20)
    nph=nb//8
    travel=np.array([np.ptp(cen[p*8:(p+1)*8]) for p in range(nph)])
    level=np.array([np.median(lvl[p*8:(p+1)*8]) for p in range(nph)])
    return travel,level
for p in sys.argv[1:]:
    t,l=analyse(p)
    print(p, 'phrases',len(t),'moving > 0.5 oct:',int((t>0.5).sum()),' > 0.3:',int((t>0.3).sum()),' median travel %.2f'%np.median(t))
    print('  travel', ' '.join('%.1f'%x for x in t))
