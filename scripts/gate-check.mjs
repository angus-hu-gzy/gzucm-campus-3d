// 校门落位自检：中心须在对应路面中心线上；双柱避开水体/绿地/建筑；横梁垂直路向。
// 用法: node scripts/gate-check.mjs（无需 preview，纯数据+几何校验）
import fs from 'node:fs';

const layout = JSON.parse(fs.readFileSync(new URL('../public/data/layout.json', import.meta.url), 'utf8'));
let fail = 0;
const expect = (cond, msg) => {
  if (cond) console.log('PASS ', msg);
  else { console.log('FAIL ', msg); fail++; }
};

function distToPolyline(x, y, pts) {
  let best = Infinity;
  for (let i = 0; i < pts.length - 1; i++) {
    const [x1, y1] = pts[i], [x2, y2] = pts[i + 1];
    const dx = x2 - x1, dy = y2 - y1;
    const len2 = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((x - x1) * dx + (y - y1) * dy) / len2));
    best = Math.min(best, Math.hypot(x - (x1 + t * dx), y - (y1 + t * dy)));
  }
  return best;
}
function inPoly(x, y, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
// 复刻 props.js 的搜索逻辑（数据域，无 three 依赖）
function pointAt(pts, t) {
  let total = 0;
  const segs = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const len = Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
    segs.push(len);
    total += len;
  }
  let d = total * t;
  for (let i = 0; i < segs.length; i++) {
    if (d <= segs[i] || i === segs.length - 1) {
      const k = segs[i] > 0 ? d / segs[i] : 0;
      const [x1, y1] = pts[i], [x2, y2] = pts[i + 1];
      return { x: x1 + (x2 - x1) * k, y: y1 + (y2 - y1) * k, dx: (x2 - x1) / (segs[i] || 1), dy: (y2 - y1) / (segs[i] || 1) };
    }
    d -= segs[i];
  }
  return { x: pts[0][0], y: pts[0][1], dx: 1, dy: 0 };
}
const buildingPolys = (layout.buildings || []).map((b) => {
  if (b.footprintPx) return b.footprintPx;
  const [cx, cy] = b.centerPx, [w, h] = b.sizePx;
  const a = ((b.rotation || 0) * Math.PI) / 180;
  const cos = Math.cos(a), sin = Math.sin(a);
  return [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]].map(([px, py]) => [cx + px * cos - py * sin, cy + px * sin + py * cos]);
});
function pillarClear(px, py) {
  for (const w of layout.water || []) if (distToPolyline(px, py, w.pointsPx) < w.widthPx / 2 + 2) return false;
  for (const gz of layout.greenZones || []) {
    const poly = gz.pointsPx;
    if (inPoly(px, py, poly)) return false;
    const cx = poly.reduce((s, p) => s + p[0], 0) / poly.length;
    const cy = poly.reduce((s, p) => s + p[1], 0) / poly.length;
    const buffered = poly.map(([x, y]) => [cx + (x - cx) * 1.08 + Math.sign(x - cx) * 2, cy + (y - cy) * 1.08 + Math.sign(y - cy) * 2]);
    if (inPoly(px, py, buffered)) return false;
  }
  for (const poly of buildingPolys) {
    const cx = poly.reduce((s, p) => s + p[0], 0) / poly.length;
    const cy = poly.reduce((s, p) => s + p[1], 0) / poly.length;
    const buffered = poly.map(([x, y]) => [cx + (x - cx) * 1.1 + Math.sign(x - cx) * 3, cy + (y - cy) * 1.1 + Math.sign(y - cy) * 3]);
    if (inPoly(px, py, buffered)) return false;
  }
  return true;
}
const GATES = [
  { id: 'gate-nw', path: 'gzy-road', tRange: [0.1, 0.9], prefer: 0.5, spanPx: 17 },
  { id: 'gate-se', path: 'guangyao-road', tRange: [0.25, 0.9], prefer: 0.45, spanPx: 17 },
];
for (const gate of GATES) {
  const src = layout.paths.find((p) => p.id === gate.path);
  const [t0, t1] = gate.tRange;
  const mid = gate.prefer;
  let placed = null, placedT = null;
  for (let k = 0; k <= 40 && !placed; k++) {
    for (const t of k === 0 ? [mid] : [mid + k * 0.02, mid - k * 0.02]) {
      if (t < t0 || t > t1) continue;
      const at = pointAt(src.pointsPx, t);
      const half = gate.spanPx / 2;
      const p1 = [at.x - at.dy * half, at.y + at.dx * half];
      const p2 = [at.x + at.dy * half, at.y - at.dx * half];
      if (pillarClear(p1[0], p1[1]) && pillarClear(p2[0], p2[1])) { placed = { at, p1, p2 }; placedT = t; break; }
    }
  }
  expect(!!placed, `${gate.id} 找到合法落位 t=${placedT?.toFixed(2)} center=(${placed?.at.x.toFixed(0)},${placed?.at.y.toFixed(0)})`);
  if (!placed) continue;
  const { at, p1, p2 } = placed;
  // 中心在路面中心线上（点到折线距离 ≈0）
  const dCenter = distToPolyline(at.x, at.y, src.pointsPx);
  expect(dCenter < 0.5, `${gate.id} 中心吸附路面中心线 dist=${dCenter.toFixed(3)}px`);
  // 双柱避开水体（净距 ≥ 河半宽+2px）与绿地
  let waterOk = true, greenOk = true;
  for (const p of [p1, p2]) {
    for (const w of layout.water || []) if (distToPolyline(p[0], p[1], w.pointsPx) < w.widthPx / 2 + 2) waterOk = false;
    for (const gz of layout.greenZones || []) if (inPoly(p[0], p[1], gz.pointsPx)) greenOk = false;
  }
  expect(waterOk, `${gate.id} 双柱避开水体`);
  expect(greenOk, `${gate.id} 双柱避开绿地`);
  // 横梁垂直路向：柱连线方向 · 路切向 ≈ 0
  const bx = p2[0] - p1[0], by = p2[1] - p1[1];
  const dot = Math.abs(bx * at.dx + by * at.dy) / Math.hypot(bx, by);
  expect(dot < 0.01, `${gate.id} 横梁垂直路向 dot=${dot.toFixed(4)}`);
  // 渲染朝向公式：rotation.y=atan2(-dx,-dy) 把局部+X转到 (cosθ,-sinθ)，
  // 应与柱连线（路法向）平行：|cross| ≈ 0 且 dot 为正或负均可（梁双向对称）
  const theta = Math.atan2(-at.dx, -at.dy);
  const beamX = Math.cos(theta), beamZ = -Math.sin(theta);
  const cross = Math.abs(beamX * (by / Math.hypot(bx, by)) - beamZ * (bx / Math.hypot(bx, by)));
  expect(cross < 0.01, `${gate.id} rotation.y 公式与柱连线对齐 cross=${cross.toFixed(4)}`);
}
console.log(fail ? `\n${fail} failed` : '\nGATE ALL PASS');
process.exit(fail ? 1 : 0);