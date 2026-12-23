// node scripts/presets.mjs [url] - fps, draw calls and triangles per preset, one browser at a time. The last row imitates a phone: small screen, 3x pixels, CPU slowed 4 times.
import { chromium } from '@playwright/test';
const b = await chromium.launch({ channel: 'chromium', args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] }), wd = setTimeout(() => { console.log('gave up after 110 s'); process.exit(1); }, 110000);
for (const [q, w, h, dpr, slow] of [['low', 1920, 1080, 1, 1], ['high', 1920, 1080, 1, 1], ['low', 844, 390, 3, 4]]) {
  const c = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dpr }), p = await c.newPage(); await p.goto(process.argv[2] ?? 'http://localhost:5173/'); await p.waitForFunction('window.__g?.phase==="title"');
  await p.evaluate(`__g.save.data.settings.quality='${q}';__g.game.applySettings();__g.play('daily')`); await p.waitForFunction('__g.phase==="run"'); if (slow > 1) await (await c.newCDPSession(p)).send('Emulation.setCPUThrottlingRate', { rate: slow });
  const out = []; for (const z of [1, 2, 3, 4, 5]) { await p.evaluate(`__g.game.sim.jump(${z});__g.game.sim.car.meters.god=true;__g.game.resetViews();__g.game.autopilot=true`); await p.waitForTimeout(1200);
    out.push(await p.evaluate(`new Promise(r=>{const f=[];let l=performance.now(),t0=l,c=0,t=0;(function k(){const n=performance.now();f.push(n-l);l=n;const i=__g.game.R.info;c=Math.max(c,i.calls);t=Math.max(t,i.tris);if(n-t0<3500)requestAnimationFrame(k);else{f.sort((a,b)=>a-b);r('z${z + 1} '+(1000*f.length/(n-t0)).toFixed(0)+'fps p95 '+f[f.length*.95|0].toFixed(0)+'ms '+c+'c '+(t/1000|0)+'k')}})()})`)); }
  console.log(q, `${w}x${h}@${dpr} cpu/${slow}`, '|', out.join(' | '), '| quality', await p.evaluate('__g.game.R.quality')); await c.close(); }
clearTimeout(wd); await b.close();
