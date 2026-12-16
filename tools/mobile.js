const { chromium } = require('playwright-core');
(async()=>{
  const b = await chromium.launch({executablePath:'/usr/bin/google-chrome', args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  for (const mode of ['', '?fallback']) {
  const ctx = await b.newContext({viewport:{width:390,height:844}, deviceScaleFactor:3, isMobile:true, hasTouch:true});
  const p = await ctx.newPage(); const errs=[]; p.on('pageerror',e=>errs.push(e.message));
  const tag = mode ? 'fb' : 'nat';
  // forma: start, type name via tap
  await p.goto('http://localhost:8765/impossible-form.html'+mode); await p.waitForTimeout(400);
  await p.tap('#startBtn'); await p.waitForTimeout(1000);
  let r = await p.evaluate(()=>{const e=document.querySelector('#root input[name=name]').getBoundingClientRect();return [e.x+e.width/2,e.y+e.height/2]});
  await p.touchscreen.tap(r[0],r[1]); await p.keyboard.type('Ana');
  console.log(tag,'forma typed:', await p.evaluate(()=>document.querySelector('#root input[name=name]').value));
  await p.screenshot({path:`/tmp/t/shots/m-forma-${tag}.png`});
  // password
  await p.goto('http://localhost:8765/cursed-password.html'+mode); await p.waitForTimeout(500);
  await p.tap('#startBtn'); await p.waitForTimeout(500);
  r = await p.evaluate(()=>{const e=document.querySelector('#pw').getBoundingClientRect();return [e.x+e.width/2,e.y+e.height/2]});
  await p.touchscreen.tap(r[0],r[1]); await p.keyboard.type('Hello1!');
  console.log(tag,'pw unlocked:', await p.evaluate(()=>__game.state.unlocked), 'mode', await p.evaluate(()=>__game.mode));
  await p.screenshot({path:`/tmp/t/shots/m-pw-${tag}.png`});
  // button
  await p.goto('http://localhost:8765/dont-touch-the-button.html'+mode); await p.waitForTimeout(400);
  await p.evaluate(()=>{window.__testOrder=['press','color']}); await p.tap('#startBtn'); await p.waitForTimeout(1300);
  r = await p.evaluate(()=>{const e=__game.state.g.sprites[0].el.getBoundingClientRect();return [e.x+e.width/2,e.y+e.height/2]});
  await p.touchscreen.tap(r[0],r[1]); await p.waitForTimeout(300);
  console.log(tag,'button score', await p.evaluate(()=>__game.state.score));
  await p.waitForTimeout(1800); await p.screenshot({path:`/tmp/t/shots/m-btn-${tag}.png`});
  console.log(tag,'errors', errs);
  await ctx.close();
  }
  await b.close();
})();
