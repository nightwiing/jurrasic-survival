// usage: node scripts/sheet.mjs out.png cols img... - tiles screenshots into one contact sheet
import { chromium } from '@playwright/test'; import { readFileSync } from 'node:fs';
setTimeout(() => process.exit(1), 30000).unref();
const [, , out, cols, ...im] = process.argv, b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1560, height: 400 } });
await p.setContent(`<body style="margin:0;background:#000;display:grid;grid-template-columns:repeat(${cols},1fr);gap:3px">` + im.map((f) => `<img style="width:100%;display:block" src="data:image/png;base64,${readFileSync(f).toString('base64')}">`).join('')); await p.waitForTimeout(200); await p.screenshot({ path: out, fullPage: true }); await b.close();
