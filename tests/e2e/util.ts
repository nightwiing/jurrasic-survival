import { expect, test as base, type Page } from '@playwright/test';
/** Fails any test that logs an error or warning to the console. */
export const test = base.extend<{ log: string[] }>({ log: [async ({ page }, use) => { const l: string[] = []; page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') l.push(m.text().slice(0, 600)); }); page.on('pageerror', (e) => l.push(String(e.stack))); await use(l); expect(l).toEqual([]); }, { auto: true }] });
export { expect };
/* eslint-disable @typescript-eslint/no-explicit-any */
export const boot = async (p: Page, q = ''): Promise<void> => { await p.goto('/' + q); await p.waitForFunction(() => (window as any).__g?.phase === 'title', null, { timeout: 30000 }); await p.waitForTimeout(500); };
export const phase = (p: Page, s: string, t = 15000) => p.waitForFunction((v) => (window as any).__g.phase === v, s, { timeout: t });
export const ev = <T>(p: Page, code: string): Promise<T> => p.evaluate(code) as Promise<T>;
export const shot = (p: Page, n: string) => p.screenshot({ path: `test-results/shots/${n}.png` });
/** Starts a story run from the title using only the keyboard. */
export const startStory = async (p: Page): Promise<void> => { await p.keyboard.press('Enter'); await expect(p.locator('.screen')).toContainText('Choose a run'); await p.keyboard.press('Enter'); await phase(p, 'intro'); await p.waitForTimeout(400); await p.keyboard.press('Enter'); await phase(p, 'run'); };
