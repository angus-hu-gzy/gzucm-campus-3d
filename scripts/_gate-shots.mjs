// 校门横梁朝向复拍 + 运行时垂直度断言（横梁世界方向 · 路切向 ≈ 0）
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright-core');
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', args: ['--headless=new', '--disable-gpu', '--use-gl=angle', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
const errs = [];
p.on('pageerror', (e) => errs.push(e.message));
p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
await p.goto('http://127.0.0.1:4173/', { waitUntil: 'networkidle' });
await p.waitForTimeout(2000);
let fail = 0;
for (const [id, pathId] of [['gate-nw', 'gzy-road'], ['gate-se', 'guangyao-road']]) {
  const r = await p.evaluate(([gid, pid]) => {
    const g = window.__GZUCM__;
    const gate = g.props.children.find((c) => c.name === gid);
    const src = g.layout.paths.find((x) => x.id === pid);
    // 横梁世界方向：局部 +X 经 rotation.y 变换
    const dir = new (gate.position.constructor)(1, 0, 0).applyAxisAngle(new (gate.position.constructor)(0, 1, 0), gate.rotation.y);
    // 最近路段切向（px 域 → 世界 (dx, dz)）
    const [cpx, cpy] = gate.userData.centerPx;
    let best = Infinity, tan = null;
    const pts = src.pointsPx;
    for (let i = 0; i < pts.length - 1; i++) {
      const [x1, y1] = pts[i], [x2, y2] = pts[i + 1];
      const dx = x2 - x1, dy = y2 - y1;
      const len2 = dx * dx + dy * dy || 1;
      const t = Math.max(0, Math.min(1, ((cpx - x1) * dx + (cpy - y1) * dy) / len2));
      const d = Math.hypot(cpx - (x1 + t * dx), cpy - (y1 + t * dy));
      if (d < best) { best = d; const len = Math.sqrt(len2); tan = [dx / len, dy / len]; }
    }
    const dot = Math.abs(dir.x * tan[0] + dir.z * tan[1]);
    // 双柱世界落点是否在路两侧（法向符号相反）
    const half = 17 / 2;
    g.modes.setOrbitView({ targetPosition: [gate.position.x, 3, gate.position.z], distance: 110, azimuth: 3.6, polar: 0.75 }, true);
    return { dot: +dot.toFixed(5), centerDist: +best.toFixed(3), rotY: +gate.rotation.y.toFixed(3) };
  }, [id, pathId]);
  const ok = r.dot < 0.01 && r.centerDist < 0.5;
  if (!ok) fail++;
  console.log(ok ? 'PASS' : 'FAIL', id, JSON.stringify(r));
  await p.waitForTimeout(800);
  await p.screenshot({ path: `debug/shot-${id}-perp.png` });
}
console.log('errors', errs.length, errs.join('|'));
await b.close();
process.exit(fail || errs.length ? 1 : 0);