const { chromium } = require('playwright-core');
const mode = process.argv[2] || 'native';
(async()=>{
  const b = await chromium.launch({executablePath:'/usr/bin/google-chrome', args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  const p = await b.newPage({viewport:{width:1280,height:800}, deviceScaleFactor:2});
  const errs=[]; p.on('pageerror',e=>errs.push(e.message)); p.on('console',m=>{if(m.type()==='error'||m.type()==='warning')errs.push(m.text())});
  await p.goto('http://localhost:8765/dont-touch-the-button.html'+(mode==='fallback'?'?fallback':''));
  await p.waitForTimeout(500);
  const order=['press','dont','catch','shell','cookies','color','slider','type','count','traffic','hold','animals','dont','press','dont','dont'];
  await p.evaluate(o=>window.__testOrder=o, order);
  const shot = async n => p.screenshot({path:`/tmp/t/shots/btn-${mode}-${n}.png`});
  const S = () => p.evaluate(()=>({score:__game.state.score, lives:__game.state.lives, id:__game.state.g?.def.id, phase:__game.state.g?.phase, t:__game.state.g?.t}));
  const waitPlay = async id => { for(let i=0;i<100;i++){ const s=await S(); if(s.id===id && s.phase==='play') return; await p.waitForTimeout(50);} throw new Error('never reached play '+id); };
  const spriteRect = idx => p.evaluate(i=>{const s=__game.state.g.sprites[i];const r=s.el.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}}, idx);
  const selRect = sel => p.evaluate(s=>{const e=[...document.querySelectorAll(s)].find(e=>!e.inert && !e.closest('[inert]'));const r=e.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}}, sel);
  console.log('mode', await p.evaluate(()=>HIC.native));
  await p.click('#startBtn');
  const results=[];
  for (const id of order) {
    await waitPlay(id); const before = await S();
    try {
    switch(id){
      case 'press': { const r=await spriteRect(0); await p.mouse.click(r.x,r.y); break; }
      case 'dont': if (results.filter(x=>x.id==='dont').length===0) { await p.mouse.move(5,795); await p.waitForTimeout(4500);} else { const r=await spriteRect(0); await p.mouse.click(r.x,r.y);} break;
      case 'catch': for(let i=0;i<15;i++){ const r=await spriteRect(0); await p.mouse.click(r.x,r.y); await p.waitForTimeout(60); if((await S()).phase!=='play')break; } break;
      case 'shell': { await shot('shell'); for(let i=0;i<120;i++){ if(await p.evaluate(()=>__game.state.g.sprites.every(s=>s.interactive)))break; await p.waitForTimeout(50);} const real=await p.evaluate(()=>__game.state.g.real); const r=await spriteRect(real); await p.mouse.click(r.x,r.y); break; }
      case 'cookies': { await shot('cookies'); const r=await selRect('.reject'); await p.mouse.click(r.x,r.y); break; }
      case 'color': { await shot('color'); const i=await p.evaluate(()=>['red','blue','green','yellow'].indexOf(__game.state.g.target)); const r=await spriteRect(i); await p.mouse.click(r.x,r.y); break; }
      case 'slider': { await shot('slider'); const r=await selRect('input[type=range]'); await p.mouse.click(r.x,r.y); await p.keyboard.press('End'); break; }
      case 'type': { await shot('type'); const w=await p.evaluate(()=>__game.state.g.word); await p.keyboard.type(w.toLowerCase()); break; }
      case 'count': { const n=await p.evaluate(()=>__game.state.g.n); for(let i=0;i<n;i++){ await p.waitForTimeout(450); const r=await spriteRect(0); await p.mouse.click(r.x,r.y);} await p.waitForTimeout(900); break; }
      case 'traffic': { for(let i=0;i<120;i++){ if(await p.evaluate(()=>__game.state.g.green))break; await p.waitForTimeout(40);} const r=await spriteRect(0); await p.mouse.click(r.x,r.y); break; }
      case 'hold': { let r=await spriteRect(0); await p.mouse.move(r.x,r.y); await p.mouse.down(); for(let i=0;i<50;i++){ r=await spriteRect(0); await p.mouse.move(r.x,r.y); await p.waitForTimeout(40); if((await S()).phase!=='play')break;} await shot('hold'); await p.mouse.up(); break; }
      case 'animals': { await shot('animals'); const boxes=await p.evaluate(()=>[...__game.state.g.card.el.querySelectorAll('input')].map((i,k)=>[k,i.dataset.a])); for(const [k,a] of boxes) if(a==='1'){ const r=await p.evaluate(k=>{const e=__game.state.g.card.el.querySelectorAll('input')[k].getBoundingClientRect();return {x:e.x+e.width/2,y:e.y+e.height/2}},k); await p.mouse.click(r.x,r.y);} const r=await selRect('.ok-btn'); await p.mouse.click(r.x,r.y); break; }
    }
    } catch(e){ console.log('ERR in',id,e.message); }
    await p.waitForTimeout(250);
    const after = await S();
    if (id==='dont' && results.filter(x=>x.id==='dont').length===1) await shot('fail');
    results.push({id, won: after.score>before.score, lost: after.lives<before.lives});
    if (after.lives<=0) break;
  }
  console.log(results.map(r=>`${r.id}:${r.won?'WIN':r.lost?'LOSE':'?'}`).join(' '));
  await p.waitForTimeout(2000);
  console.log('over shown', await p.evaluate(()=>document.querySelector('#over').classList.contains('show')), 'score', await p.evaluate(()=>document.querySelector('#overScore').textContent));
  await shot('over');
  console.log('errors', errs.filter(x=>!x.includes('404')));
  await b.close();
})();
