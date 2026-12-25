// Renders the app icon from the game itself. Serve billiards/ on :8123 first. node tools/icon.mjs icon.png
import { createRequire } from 'node:module'; import fs from 'node:fs';
const { chromium } = createRequire(process.env.PW || import.meta.url)('playwright');
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 512, height: 512 } }); await p.goto('http://localhost:8123/index.html');
await p.waitForFunction('!document.body.classList.contains("loading")', null, { timeout: 90000 }); await p.waitForTimeout(3000);
const url = await p.evaluate(`(() => {
  const P = __pool, v = P.view, b = P.table.balls, spots = { 8: [0, 0], 3: [.078, .050], 12: [.066, -.062], 2: [.135, -.012] };
  b.forEach((q, i) => { q.on = !!spots[i]; if (q.on) { [q.x, q.y] = spots[i]; q.moving = false; } }); v.setBalls(b); v.handRing.visible = v.cue.visible = false; v.renderShadows();
  v.cam.clearViewOffset(); v.cam.fov = 26; v.cam.aspect = 1; v.cam.near = .02; v.cam.updateProjectionMatrix(); v.cam.up.set(0, 1, 0);
  v.cam.position.set(-.235, .79 + .115, .03); v.cam.lookAt(.004, .79 + .0245, -.002); v.cam.updateMatrixWorld();
  for (const i in spots) { const o = v.balls[i], d = v.cam.position.clone().sub(o.position); o.rotation.set(0, 0, 0); o.lookAt(v.cam.position); if (i !== '8') o.rotateY(i === '3' ? -.5 : .6); }
  v.r.render(v.scene, v.cam); return v.canvas.toDataURL('image/png'); })()`);
fs.writeFileSync(process.argv[2], Buffer.from(url.split(',')[1], 'base64')); await b.close();
