const { chromium } = require('playwright-core');
const mode = process.argv[2] || 'native';
(async()=>{
  const b = await chromium.launch({executablePath:'/usr/bin/google-chrome', args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--autoplay-policy=no-user-gesture-required']});
  const p = await b.newPage({viewport:{width:1280,height:800}, deviceScaleFactor:2});
  const errs=[]; p.on('pageerror',e=>errs.push(e.message)); p.on('console',m=>{if(m.type()==='error'||m.type()==='warning')errs.push(m.text())});
  await p.goto('http://localhost:8765/impossible-form.html'+(mode==='fallback'?'?fallback':''));
  await p.waitForTimeout(500);
  const shot = async n => p.screenshot({path:`/tmp/t/shots/forma-${mode}-${n}.png`});
  const rect = async sel => p.evaluate(s=>{const r=document.querySelector(s).getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2,w:r.width,h:r.height}}, sel);
  const clickSel = async sel => { const r=await rect(sel); await p.mouse.click(r.x,r.y); };
  const level = () => p.evaluate(()=>window.__game.state.level);
  const fails = () => p.evaluate(()=>window.__game.state.fails);
  console.log('mode', await p.evaluate(()=>HIC.native));
  await shot('0intro');
  await p.click('#startBtn'); await p.waitForTimeout(900);
  // L1: name, chase button
  await clickSel('#root input[name=name]'); await p.keyboard.type('Sami');
  await shot('1');
  for (let i=0;i<12;i++){ const r=await rect('.runner'); await p.mouse.move(r.x+5,r.y+5,{steps:3}); await p.waitForTimeout(450); }
  const dodges = await p.evaluate(()=>window.__game.state.lv.dodges);
  await shot('1b');
  await clickSel('.runner'); await p.waitForTimeout(1200);
  console.log('L1 dodges', dodges, '-> level', await level());
  // L2
  await p.waitForTimeout(500);
  await clickSel('#root input[name=email]'); await p.keyboard.type('sami@test.al'); await shot('2');
  await p.keyboard.press('Enter'); await p.waitForTimeout(1500);
  console.log('L2 -> level', await level(), 'value', await p.evaluate(()=>document.querySelector('input[name=email]')?.value));
  // L3: wrong first then right
  await p.waitForTimeout(300);
  await clickSel('#root input[name=pw]'); await p.keyboard.type('abc'); await p.keyboard.press('Enter'); await p.waitForTimeout(300);
  console.log('L3 err:', await p.evaluate(()=>document.querySelector('form .err').textContent));
  await p.keyboard.type('Akull99'); await shot('3'); await p.keyboard.press('Enter'); await p.waitForTimeout(1500);
  console.log('L3 -> level', await level());
  // L4
  await p.waitForTimeout(300);
  { const r=await rect('#root input[name=d]'); const hit=await p.evaluate(([x,y])=>{const e=document.elementFromPoint(x,y);return e&&(e.name||e.tagName+'.'+e.className)},[r.x,r.y]); console.log('L4 d rect',JSON.stringify(r),'hit',hit, 'level', await level()); }
  await clickSel('#root input[name=d]'); console.log('active after d', await p.evaluate(()=>document.activeElement.name||document.activeElement.tagName)); await p.keyboard.type('14');
  await p.selectOption('#root select[name=m]','5');
  await clickSel('#root input[name=y]'); await p.keyboard.type('1995'); await shot('4');
  console.log('L4 vals', await p.evaluate(()=>['d','m','y'].map(n=>document.querySelector(`[name=${n}]`).value)), 'active', await p.evaluate(()=>document.activeElement.name));
  await p.keyboard.press('Enter'); await p.waitForTimeout(1500);
  console.log('L4 -> level', await level(), await p.evaluate(()=>document.querySelector('form .err')?.textContent));
  // L5 bouncing
  await p.waitForTimeout(900);
  await shot('5');
  for (const [n,v] of [['street','Rruga e Durrësit'],['city','Tiranë'],['zip','1001']]) { await clickSel(`#root input[name=${n}]`); await p.keyboard.type(v); }
  console.log('L5 values', await p.evaluate(()=>['street','city','zip'].map(n=>document.querySelector(`input[name=${n}]`).value)));
  await clickSel('.runner'); await p.waitForTimeout(1500);
  console.log('L5 -> level', await level());
  // L6 terms scroll
  await p.waitForTimeout(400);
  const tr = await rect('.terms'); await p.mouse.move(tr.x,tr.y); for(let i=0;i<8;i++){ await p.mouse.wheel(0,200); await p.waitForTimeout(80);} 
  await p.waitForTimeout(300);
  console.log('L6 scrollTop', await p.evaluate(()=>document.querySelector('.terms').scrollTop), 'cb disabled', await p.evaluate(()=>document.querySelector('[name=ok]').disabled));
  await clickSel('.check input'); await shot('6');
  console.log('L6 checked', await p.evaluate(()=>document.querySelector('[name=ok]').checked));
  await clickSel('form .next'); await p.waitForTimeout(1500);
  console.log('L6 -> level', await level());
  // L7: fast approach shatters first
  await p.waitForTimeout(400);
  await clickSel('[name=human]');
  const br = await rect('form .next');
  await p.mouse.move(br.x-400, br.y-300); await p.waitForTimeout(100);
  await p.mouse.move(br.x, br.y, {steps:2}); await p.waitForTimeout(150);
  await shot('7shatter');
  console.log('L7 breaks', await p.evaluate(()=>window.__game.state.lv.breaks));
  await p.waitForTimeout(2000);
  const br2 = await rect('form .next');
  await p.mouse.move(br2.x-200, br2.y-150); await p.waitForTimeout(400);
  for (let i=1;i<=40;i++){ await p.mouse.move(br2.x-200+5*i, br2.y-150+3.75*i); await p.waitForTimeout(30);} 
  await p.waitForTimeout(200);
  console.log('L7 breaks after slow', await p.evaluate(()=>window.__game.state.lv.breaks));
  await p.mouse.down(); await p.mouse.up();
  await p.waitForTimeout(2200);
  await shot('8win');
  console.log('win shown', await p.evaluate(()=>document.querySelector('#win').classList.contains('show')), 'time', await p.evaluate(()=>document.querySelector('#winTime').textContent), 'fails', await fails());
  console.log('errors', errs);
  await b.close();
})();
