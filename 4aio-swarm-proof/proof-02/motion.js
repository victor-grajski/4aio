const fs=require('fs');const Painter=require('./src/paint.js');const {bake}=require('./bake.js');
const score=JSON.parse(fs.readFileSync(process.argv[2],'utf8'));const {baked}=bake(score,48000);
const W=320,H=180,p=new Painter(W,H,Painter.dataFrom(score,baked));
function fr(t){const o=new Uint8Array(W*H*4);p.draw(o,t);return o;}
function nd(a,b){let d=0,m=0,s=0;for(let i=0;i<a.length;i+=4){m+=a[i]+a[i+1]+a[i+2];}m/=W*H*3;for(let i=0;i<a.length;i+=4){for(let k=0;k<3;k++){d+=Math.abs(a[i+k]-b[i+k]);s+=Math.abs(a[i+k]-m);}}return d/s;}
for(const ph of [6,12,21]){const t=ph*14.545;const a=fr(t);console.log('phrase',ph,[0.5,1,2,4,8,16,32].map(dt=>dt+'s '+nd(a,fr(t+dt)).toFixed(2)).join(' | '));}
