// Prints a step list for shot.mjs: every zone plus set pieces, in parallel page groups.
const start = (i, x = '') => `(()=>{const a=__g;a.play('daily');return new Promise(r=>setTimeout(()=>{a.debug;const S=a.game.sim;S.car.meters.god=true;S.jump(${i});S.car.meters.god=true;a.game.resetViews();a.game.autopilot=true;a.game.setShot('play');${x};r(null)},700))})()`;
const info = '[__g.game.R.info.calls,__g.game.R.info.tris/1000|0,__g.game.R.fps|0,__g.phase,__g.game.sim.rex.state]';
const at = (d, s) => `(()=>{const S=__g.game.sim,c=S.car.cur,L=S.level,u=-c.z+${d};L.ensure(L.centerX(u),-u,20);const x=L.centerX(u),z=-u,y=L.routeYaw(u);${s}})()`;
const G = {
  a: [{ name: 'forest', js: start(1), wait: 6000, after: info }, { name: 'rexnear', js: at(-13, `S.rex.spawn(x,z,y,'chase');S.rex.speed=17;S.rex.roared=true;a=0;`).replace('a=0;', '') + ';__g.game.cam.behind=true;__g.game.input.held=(k)=>k==="behind"', wait: 1500, after: info }, { name: 'rexlunge', wait: 2600, after: info }],
  b: [{ name: 'valley', js: start(2), wait: 7000, after: info }, { name: 'herd', js: at(26, `S.herd.forEach((h,i)=>{const v=u+i*14;L.ensure(L.centerX(v),-v,14);h.spawn(L.centerX(v)+(i%3-1)*9,-v,1.57);h.go(1.57)})`), wait: 1500, after: info }],
  c: [{ name: 'bamboo', js: start(3), wait: 7000, after: info }, { name: 'raptors', js: at(0, `S.pack.clear();S.pack.spawn(5,1)`), wait: 3500, after: info }],
  d: [{ name: 'ridge', js: start(4), wait: 9000, after: info }, { name: 'trike', js: at(34, `S.trike.spawn(x+2,z,y+Math.PI)`), wait: 900, after: info }, { name: 'pteras', js: at(0, `S.trike.active=false;S.pteras.forEach((p,i)=>p.enter(i))`), wait: 3000, after: info }],
  e: [{ name: 'dock', js: start(5), wait: 9000, after: info }, { name: 'flare', js: at(0, `S.flares=3;S.throwFlare();S.flock.forEach((f,i)=>f.put(L.centerX(u+16+i*2)+4,-(u+16+i*2),1.57))`), wait: 700, after: info }, { name: 'ending', js: `(()=>{const S=__g.game.sim;S.state='won'})()`, wait: 3500, after: info }],
};
console.log(JSON.stringify(process.argv[2].split('').map((k) => G[k])));
