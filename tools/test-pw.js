const { chromium } = require('playwright-core');
const mode = process.argv[2] || 'native';
(async()=>{
  const b = await chromium.launch({executablePath:'/usr/bin/google-chrome', args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});
  const p = await b.newPage({viewport:{width:1280,height:800}, deviceScaleFactor:2});
  const errs=[]; p.on('pageerror',e=>errs.push(e.message)); p.on('console',m=>{if(m.type()==='error'||m.type()==='warning')errs.push(m.text())});
  await p.goto('http://localhost:8765/cursed-password.html'+(mode==='fallback'?'?fallback':''));
  await p.waitForTimeout(800);
  const shot = async n => p.screenshot({path:`/tmp/t/shots/pw-${mode}-${n}.png`});
  const rect = async sel => p.evaluate(s=>{const r=document.querySelector(s).getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}}, sel);
  console.log('mode', await p.evaluate(()=>window.__game.mode));
  await shot('0');
  await p.click('#startBtn'); await p.waitForTimeout(600);
  const r = await rect('#pw'); const hit = await p.evaluate(([x,y])=>document.elementFromPoint(x,y)?.id,[r.x,r.y]);
  console.log('pw hit at center:', hit);
  await p.mouse.click(r.x, r.y);
  console.log('focused', await p.evaluate(()=>document.activeElement.id));
  await p.keyboard.type('Hello1!'); await p.waitForTimeout(300);
  console.log('unlocked after "Hello1!"', await p.evaluate(()=>window.__game.state.unlocked));
  await shot('1');
  // find a full solution using the game's own rule checks
  const sol = await p.evaluate(()=>{ const G=window.__game, day=['sunday','monday','tuesday','wednesday','thursday','friday','saturday'][new Date().getDay()];
    const s='!Mars noon first '+G.flickWord+' '+day+' 7!'; const fails=G.RULES.slice(0,12).map((r,i)=>r.ok(s)?null:i+1).filter(Boolean); return fails.length? 'FAIL '+fails : s; });
  console.log('solution', sol);
  await p.keyboard.press('Control+A'); await p.keyboard.insertText(sol.slice(0,20)); await p.waitForTimeout(400);
  console.log('unlocked mid', await p.evaluate(()=>window.__game.state.unlocked));
  await shot('2');
  await p.keyboard.press('Control+A'); await p.keyboard.insertText(sol); await p.waitForTimeout(600);
  { let seen=false; for(let i=0;i<40&&!seen;i++){ seen = await p.evaluate(()=>document.querySelector('#flicker').style.visibility==='visible' && document.querySelector('#flicker').textContent===window.__game.flickWord); if(!seen) await p.waitForTimeout(100);} console.log('flicker word shown on form:', seen); if(seen) await shot('flicker'); }
  console.log('unlocked', await p.evaluate(()=>window.__game.state.unlocked));
  await shot('3');
  // emoji helper click should insert into focused field
  const r2 = await rect('#pw2'); await p.mouse.click(r2.x, r2.y);
  console.log('pw2 focused', await p.evaluate(()=>document.activeElement.id));
  await p.keyboard.insertText(sol.slice(0,-1)); await p.waitForTimeout(300);
  await shot('4');
  await p.keyboard.type('!'); await p.waitForTimeout(1200);
  console.log('win', await p.evaluate(()=>document.querySelector('#win').classList.contains('show')), await p.evaluate(()=>document.querySelector('#winTime').textContent));
  await shot('5');
  console.log('errors', errs.filter(x=>!x.includes('404')));
  await b.close();
})();
