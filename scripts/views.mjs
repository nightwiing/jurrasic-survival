// usage: OUT=dir node scripts/views.mjs [species...] - renders creature rigs in one browser
import { spawn } from 'node:child_process';
const sp = process.argv.slice(2), q = sp.length ? sp : ['rex', 'raptor', 'trike', 'sauropod', 'ptera', 'ornithopod'];
const g = q.map((s) => [{ name: s + '-side', url: `http://localhost:5173/?view=${s}`, js: '__g.S.ang=-1.57;__g.S.zoom=0.62;0', wait: 400 }, { name: s + '-run', js: '__g.S.ang=-2.6;__g.S.zoom=0.55;__g.S.speed=9;__g.S.turn=0.25;__g.S.p.jaw=0.6;__g.S.p.flap=1;0', wait: 1000 }]);
spawn('node', ['scripts/shot.mjs', process.env.OUT, 'http://localhost:5173/', JSON.stringify(g), '900x560'], { stdio: 'inherit' });
