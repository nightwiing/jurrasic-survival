// usage: node scripts/shot.mjs <outdir> <url> <json> [WxH]
// json: [{name, js, wait, after, noshot}] or [[...],[...]] - nested groups run in parallel pages.
import { chromium } from '@playwright/test';
import { readFileSync, mkdirSync } from 'node:fs';
setTimeout(() => { console.log('WATCHDOG: gave up after 60s'); process.exit(1); }, 60000).unref();
const [, , out, url, list, size] = process.argv; mkdirSync(out, { recursive: true });
const [W, H] = (size ?? '1280x720').split('x').map(Number);
const b = await chromium.launch({ channel: 'chromium', args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
const errs = []; let L = JSON.parse(list.startsWith('[') ? list : readFileSync(list, 'utf8')); if (!Array.isArray(L[0])) L = [L];
await Promise.all(L.map(async (steps) => {
  const p = await (await b.newContext({ viewport: { width: W, height: H } })).newPage();
  p.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') { const t = m.text(), i = t.indexOf('ERROR:'); errs.push(i > 0 ? t.slice(i, i + 260) : t.slice(0, 500)); }; }); p.on('pageerror', (e) => errs.push('PAGEERR ' + e.stack));
  await p.goto(steps[0].url ?? url, { timeout: 15000 }); await p.waitForFunction('window.__g', null, { timeout: 20000 }).catch(() => errs.push('no __g')); await p.waitForTimeout(400);
  for (const s of steps) { try { if (s.js) { const r = await p.evaluate(s.js); if (r !== undefined && r !== null) console.log(s.name, JSON.stringify(r)); } await p.waitForTimeout(s.wait ?? 700); if (!s.noshot) await p.screenshot({ path: `${out}/${s.name}.png` }); if (s.after) console.log(s.name, JSON.stringify(await p.evaluate(s.after))); } catch (e) { console.log(s.name, 'ERR', String(e).slice(0, 400)); } }
}));
console.log('errors:', [...new Set(errs)].slice(0, 6).join('\n---\n') || 'none'); await b.close();
