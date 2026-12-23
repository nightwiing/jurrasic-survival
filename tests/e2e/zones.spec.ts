import { boot, ev, expect, phase, shot, test } from './util';
const N = ['garage', 'forest', 'valley', 'bamboo', 'ridge', 'dock'];
N.forEach((n, i) => test(`zone ${i + 1} ${n}: drives, looks right, stays in budget`, async ({ page }) => {
  await boot(page, '?debug=1'); await ev(page, `__g.play('daily')`); await phase(page, 'run'); await page.locator('[data-d="God"]').click(); await page.locator('[data-d="Autopilot"]').click(); if (i) await page.locator(`[data-d="${i + 1}"]`).click(); await ev(page, `document.getElementById('dbg').style.display='none'`); const u0 = await ev<number>(page, '-__g.game.sim.car.cur.z'); let calls = 0, tris = 0; const fps: number[] = [];
  for (let k = 0; k < 3; k++) { for (let q = 0; q < 4; q++) { await page.waitForTimeout(900); const r = await ev<number[]>(page, '[__g.game.R.info.calls,__g.game.R.info.tris,__g.game.R.fps]'); calls = Math.max(calls, r[0]!); tris = Math.max(tris, r[1]!); fps.push(r[2]!); } await shot(page, `zone${i + 1}-${n}-${k + 1}`); }
  expect(await ev<number>(page, '-__g.game.sim.car.cur.z')).toBeGreaterThan(u0 + 60); console.log(`${n}: max ${calls} calls, ${(tris / 1000) | 0}k tris, fps min ${Math.min(...fps.slice(2)).toFixed(0)}, scale ${await ev<number>(page, '__g.game.R.scale')}`); expect(calls).toBeLessThan(250); expect(tris).toBeLessThan(700000);
}));
