// 建筑布局校验：旋转矩形（OBB）两两相交（SAT）+ 四角在校园轮廓内 + 建筑与河道最小间距
// 用法: node scripts/layout-check.mjs
import fs from 'node:fs';
import { pointInPolygon } from '../src/utils/coord.js';

const layout = JSON.parse(fs.readFileSync(new URL('../public/data/layout.json', import.meta.url), 'utf8'));

// 刻意连体/相邻成组的教学楼A/B栋连体组（组内允许相交；西侧为教学楼A栋南北段，东侧为教学楼B栋南北段）
const CONNECTED_GROUPS = [['b-jiaoxue', 'b-weiming1', 'b-weiming2', 'b-weiming3']];
const groupOf = (id) => CONNECTED_GROUPS.findIndex((g) => g.includes(id));

/** 旋转矩形四角（px 坐标；rotation 顺时针，py 向下，与屏幕一致） */
export function rectCorners(b) {
  const [cx, cy] = b.centerPx;
  const [w, h] = b.sizePx;
  const a = ((b.rotation || 0) * Math.PI) / 180;
  const cos = Math.cos(a), sin = Math.sin(a);
  return [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]].map(([x, y]) => [
    cx + x * cos - y * sin,
    cy + x * sin + y * cos,
  ]);
}

/** SAT：两个凸四边形是否相交（含边接触） */
export function polysIntersect(A, B) {
  for (const poly of [A, B]) {
    for (let i = 0; i < poly.length; i++) {
      const [x1, y1] = poly[i];
      const [x2, y2] = poly[(i + 1) % poly.length];
      const nx = -(y2 - y1), ny = x2 - x1;
      let minA = Infinity, maxA = -Infinity, minB = Infinity, maxB = -Infinity;
      for (const [x, y] of A) { const d = x * nx + y * ny; minA = Math.min(minA, d); maxA = Math.max(maxA, d); }
      for (const [x, y] of B) { const d = x * nx + y * ny; minB = Math.min(minB, d); maxB = Math.max(maxB, d); }
      if (maxA < minB || maxB < minA) return false;
    }
  }
  return true;
}

/** 点到线段距离 */
function distToSeg(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1, dy = y2 - y1;
  const len2 = dx * dx + dy * dy || 1;
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / len2));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}
/** 两线段距离（相交为 0） */
function segSegDist(a1, a2, b1, b2) {
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const d1 = cross(b1, b2, a1), d2 = cross(b1, b2, a2), d3 = cross(a1, a2, b1), d4 = cross(a1, a2, b2);
  if (((d1 > 0) !== (d2 > 0)) && ((d3 > 0) !== (d4 > 0))) return 0;
  return Math.min(
    distToSeg(a1[0], a1[1], b1[0], b1[1], b2[0], b2[1]),
    distToSeg(a2[0], a2[1], b1[0], b1[1], b2[0], b2[1]),
    distToSeg(b1[0], b1[1], a1[0], a1[1], a2[0], a2[1]),
    distToSeg(b2[0], b2[1], a1[0], a1[1], a2[0], a2[1])
  );
}
/** 建筑矩形到河道折线的岸线净距（px）：边到折线最小距离 - 河半宽 */
export function buildingRiverClearance(b, river) {
  const cs = rectCorners(b);
  let min = Infinity;
  for (let i = 0; i < 4; i++) {
    for (let j = 0; j < river.pointsPx.length - 1; j++) {
      min = Math.min(min, segSegDist(cs[i], cs[(i + 1) % 4], river.pointsPx[j], river.pointsPx[j + 1]));
    }
  }
  // 建筑中心若在河带内（完全被覆盖的极端情况）
  return min - river.widthPx / 2;
}

let fail = 0;
const expect = (cond, msg) => {
  if (cond) console.log('PASS ', msg);
  else { console.log('FAIL ', msg); fail++; }
};

const buildings = layout.buildings || [];
const corners = new Map(buildings.map((b) => [b.id, rectCorners(b)]));

// 景观地标造型的占地矩形（与 buildings.js 造型外扩一致：
// 同心园绿地 width*1.4 × width*1.1；一河两岸水带 width × ~13px 栏杆外包；校训石花坛 ~width*1.9 方形）
const landmarksData = JSON.parse(fs.readFileSync(new URL('../public/data/landmarks.json', import.meta.url), 'utf8'));
const SCENIC_FOOTPRINT = {
  river: (lm) => [lm.sizePx[0] * 1.02, 13.2],
  'motto-stone': (lm) => [lm.sizePx[0] * 1.9, lm.sizePx[0] * 1.9],
  'tongxin-garden': (lm) => [lm.sizePx[0] * 1.4, lm.sizePx[0] * 1.1],
};
const scenicRects = (landmarksData.landmarks || [])
  .filter((lm) => SCENIC_FOOTPRINT[lm.id])
  .map((lm) => ({ id: lm.id, label: lm.name, centerPx: lm.positionPx, sizePx: SCENIC_FOOTPRINT[lm.id](lm), rotation: lm.rotation || 0 }));
const scenicCorners = new Map(scenicRects.map((s) => [s.id, rectCorners(s)]));

// 供 coord-check.mjs 复用的检查函数
export function checkNoOverlap() {
  const overlaps = [];
  for (let i = 0; i < buildings.length; i++) {
    for (let j = i + 1; j < buildings.length; j++) {
      const a = buildings[i], b = buildings[j];
      const ga = groupOf(a.id), gb = groupOf(b.id);
      if (ga >= 0 && ga === gb) continue;
      if (polysIntersect(corners.get(a.id), corners.get(b.id))) overlaps.push(`${a.label}(${a.id}) × ${b.label}(${b.id})`);
    }
  }
  return overlaps;
}
export function checkCornersInside() {
  const outside = [];
  for (const b of buildings) {
    for (const [x, y] of corners.get(b.id)) {
      if (!pointInPolygon(x, y, layout.campus.outlinePx)) { outside.push(`${b.label}(${b.id}) 角(${x.toFixed(0)},${y.toFixed(0)})`); break; }
    }
  }
  return outside;
}
/** 景观地标造型占地不与任何建筑穿模 */
export function checkScenicNoOverlap() {
  const hits = [];
  for (const s of scenicRects) {
    for (const b of buildings) {
      if (polysIntersect(scenicCorners.get(s.id), corners.get(b.id))) hits.push(`${s.label}(${s.id}) × ${b.label}(${b.id})`);
    }
  }
  return hits;
}

const isMain = (process.argv[1] || '').replace(/\\/g, '/').endsWith('layout-check.mjs');
if (isMain) {
  // 1. 两两不相交（同组豁免）
  const overlaps = checkNoOverlap();
  expect(overlaps.length === 0, `建筑包围盒两两不相交（教学楼A/B栋连体组豁免）${overlaps.length ? '：' + overlaps.join('；') : ''}`);

  // 2. 四角均在校园轮廓内
  const outside = checkCornersInside();
  expect(outside.length === 0, `所有建筑四角位于校园轮廓内${outside.length ? '：' + outside.join('；') : ''}`);

  // 3. 建筑与河道岸线净距 ≥ 3px（≈3.3m）
  const MIN_CLEAR = 3;
  const nearRiver = [];
  for (const b of buildings) {
    for (const r of layout.water || []) {
      const c = buildingRiverClearance(b, r);
      if (c < MIN_CLEAR) nearRiver.push(`${b.label} × ${r.label}: ${c.toFixed(1)}px`);
    }
  }
  expect(nearRiver.length === 0, `建筑与河道岸线净距 ≥ ${MIN_CLEAR}px${nearRiver.length ? '：' + nearRiver.join('；') : ''}`);

  // 4. 景观地标造型占地不与建筑穿模
  const scenicHits = checkScenicNoOverlap();
  expect(scenicHits.length === 0, `景观地标（一河两岸/校训石/同心园）不与建筑穿模${scenicHits.length ? '：' + scenicHits.join('；') : ''}`);

  console.log(fail ? `\n${fail} failed` : '\nLAYOUT ALL PASS');
  process.exit(fail ? 1 : 0);
}