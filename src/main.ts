import { App } from './core/app';
import { loadForest } from './fx/forest';
import { fontsReady } from './ui/style';
const q = new URLSearchParams(location.search), view = q.get('view'), root = document.getElementById('app')!;
if (view) void import('./creatures/viewer').then((m) => m.viewer(view)); else void start();
async function start(): Promise<void> {
  const l = document.createElement('div'); l.id = 'load'; l.innerHTML = '<h2><span class="st">Last Ferry</span></h2><div style="width:220px;background:#0b0c09;border:1px solid #6d6a55;padding:2px"><i></i></div><span class="dim small">Growing a forest</span>'; const bar = l.querySelector('i')!;
  let app: App; try { app = new App(root); } catch (e) { root.innerHTML = '<p style="color:#e8e2cd;font:16px sans-serif;padding:40px">This game needs WebGL 2. Please enable hardware acceleration or try a current browser.</p>'; throw e; }
  root.append(l); await fontsReady(); document.documentElement.style.setProperty('--ts', String(app.save.data.settings.textSize)); await new Promise((r) => setTimeout(r, 30));
  try { await loadForest(app.save.data.settings.quality === 'low' ? 512 : 1024, (k) => (bar.style.transform = `scaleX(${k * 0.6})`)); } catch (e) { l.querySelector('.small')!.textContent = 'The forest textures did not load. Check the connection and reload.'; throw e; }
  await app.boot((k) => (bar.style.transform = `scaleX(${0.6 + 0.4 * k})`)); l.style.opacity = '0'; setTimeout(() => l.remove(), 550); Object.assign(window, { __g: app });
}
