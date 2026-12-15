const fs=require('fs');
for(const r of ['a','b','c','d']){
  const n=JSON.parse(fs.readFileSync(`runs/${r}/score.json`));
  const o=JSON.parse(fs.readFileSync(`runs/${r}/score-mix01.json`));
  const live=new Set(['texture','line']);
  const strip=e=>JSON.stringify({phrase:e.phrase,part:e.part,move:e.move,before:e.before,after:e.after});
  const ne=n.events.filter(e=>!live.has(e.part)).map(strip), oe=o.events.filter(e=>!live.has(e.part)).map(strip);
  const same=ne.length===oe.length&&ne.every((x,i)=>x===oe[i]);
  console.log(`== ${r} version ${n.version} heard ${n.heard.length} events ${n.events.length} sixSame ${same} (${ne.length}/${oe.length})`);
  for(const p of live){
    const mv=n.events.filter(e=>e.part===p&&e.move&&e.move.op!=='hold').map(e=>`${e.phrase}:${e.agent==='room'?'ROOM ':''}${e.move.op} ${e.move.param??('s'+e.move.index)} ${e.move.by>0?'+':''}${e.move.by}/${e.move.over}`);
    console.log(' ',p,mv.join(' | '));
  }
  const h=n.heard, oh=o.heard;
  const row=(k,H)=>H.map(x=>{const v=x[k]; return v<=-100?'  .':String(Math.round(v)).padStart(3)}).join(' ');
  console.log('  kick   ',row('kick',h));
  console.log('  tex new',row('texture',h));
  console.log('  tex old',row('texture',oh));
  console.log('  lin new',row('line',h));
  console.log('  lin old',row('line',oh));
  console.log('  keys', Object.keys(h[0]).join(','));
}
