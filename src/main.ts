import { App } from './core/app';
const q = new URLSearchParams(location.search), view = q.get('view'), root = document.getElementById('app')!;
if (view) void import('./creatures/viewer').then((m) => m.viewer(view)); else void start();
async function start(): Promise<void> {
  const l = document.createElement('div'); l.id = 'load'; l.innerHTML = '<h2><span class="st">Last Ferry</span></h2><div style="width:220px;background:#1b2b26"><i></i></div><span class="dim small">Growing a forest</span>'; const bar = l.querySelector('i')!;
  let app: App; try { app = new App(root); } catch (e) { root.innerHTML = '<p style="color:#e8e2cd;font:16px sans-serif;padding:40px">This game needs WebGL 2. Please enable hardware acceleration or try a current browser.</p>'; throw e; }
  root.append(l); document.documentElement.style.setProperty('--ts', String(app.save.data.settings.textSize)); await new Promise((r) => setTimeout(r, 30)); await app.boot((k) => (bar.style.transform = `scaleX(${k})`)); l.style.opacity = '0'; setTimeout(() => l.remove(), 550); Object.assign(window, { __g: app });
}
