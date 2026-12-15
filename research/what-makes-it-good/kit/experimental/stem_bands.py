import numpy as np, soundfile as sf, sys, json
SR=48000; PH=8*4*60/132.0  # phrase seconds
def load(p):
    x,sr=sf.read(p,dtype='float32'); assert sr==SR, sr
    return x
def band_db(x, lo, hi, n=62):
    # per phrase level of one band, mono-power average of L and R, via FFT of 2^15 blocks
    N=32768; out=[]
    f=np.fft.rfftfreq(N,1/SR); m=(f>=lo)&(f<hi); w=np.hanning(N); norm=(w**2).sum()*N/2
    for p in range(n):
        a=int(p*PH*SR); b=int((p+1)*PH*SR); seg=x[a:b]
        if len(seg)<N: out.append(-120); continue
        acc=0;k=0
        for s in range(0,len(seg)-N,N//2):
            for ch in (0,1):
                X=np.fft.rfft(seg[s:s+N,ch]*w); acc+=(np.abs(X[m])**2).sum()/norm; k+=1
        out.append(10*np.log10(acc/k+1e-14))
    return np.array(out)
if __name__=='__main__':
    stems={k:load(f'stems/{k}.wav') for k in ['full','bed','hats','tex','rest']}
    res={}
    for name,(lo,hi) in {'2k-6k':(2000,6000),'6k-16k':(6000,16000),'200-2k':(200,2000),'all':(20,20000)}.items():
        res[name]={k:band_db(v,lo,hi).round(1).tolist() for k,v in stems.items()}
    json.dump(res,open('stems/bands.json','w'))
    for name in ['2k-6k','6k-16k']:
        print('==',name,' phrase: full bed hats tex rest | bed-full')
        r=res[name]
        for p in range(62):
            print('%2d  %6.1f %6.1f %6.1f %6.1f %6.1f | %5.1f'%(p,r['full'][p],r['bed'][p],r['hats'][p],r['tex'][p],r['rest'][p],r['bed'][p]-r['full'][p]))
