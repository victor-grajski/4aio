var P=require('./page/protocol.js'), LV=require('./page/live.js'), PL=require('./page/players.js').Players;
var seed=+process.argv[2]||1; function rnd(){ seed=(seed*1664525+1013904223)>>>0; return seed/4294967296; }
var set=new LV.LiveSet(48000), pl=new PL.Code(rnd), N=+process.argv[3]||70, refused=0, moves=0;
pl.prepare(set);
set.collect=function(r){ return r<N?pl.collect(r,set):null; };
set.onClose=function(r,ev){ if(!ev) return; ev.forEach(function(e){ if(e.refused){refused++; console.log('REFUSED',r,e.part,JSON.stringify(e.move),e.refused);} else if(e.move.op!=='hold'){moves++; if(process.argv[4]) console.log(r,e.part,P.moveText(e),'|',e.note);} }); pl.afterClose(r,set); };
var L=new Float32Array(2048),R=new Float32Array(2048), peak=0;
var t0=Date.now();
while(!set.done()){ set.renderTo(set.head()+48000, function(l,r){ for(var i=0;i<l.length;i++){ var a=Math.abs(l[i]); if(a>peak) peak=a; } }); }
console.log('phrases',set.closed,'moves',moves,'refused',refused,'peak',peak.toFixed(3),'ms',Date.now()-t0);
for(var i=0;i<set.heard.length;i+=4){ var h=set.heard[i]; if(h) console.log(i, ['kick','bass','hats','perc','line','pad','master'].map(function(k){return k+' '+h[k];}).join('  ')); }
console.log(JSON.stringify(set.score.s));
