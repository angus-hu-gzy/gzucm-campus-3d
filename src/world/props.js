import * as THREE from 'three';
import { pxToWorld, pxToUnits } from '../utils/coord.js';
import { getPavingTexture, boxUVsInMeters } from './textures.js';

/**
 * 校园软装（props）：路灯 + 校门门楼（V2 软装精修）。
 * 路灯 InstancedMesh（杆/臂/灯头 3 组实例，共享几何材质），沿主要校内道路两侧
 * 按间距采样，严格避开路面中心、水体、树木、建筑轮廓与校园边界；
 * 不进第一人称碰撞体（colliders 仅来自 buildings），不堵通道。
 * 全部 Mesh/InstancedMesh 挂 userData.themeKey，三主题换色一致。
 */

const LAMP_ROWS = [
  { path: 'hongmian', stepPx: 26, offsetPx: 4.5, sides: [1, -1] },      // 红棉路两侧
  { path: 'xiangzhang', stepPx: 28, offsetPx: 4.5, sides: [1] },        // 香樟路东侧
  { path: 'yaowang-south', stepPx: 30, offsetPx: 4.5, sides: [-1] },    // 药王山南缘路北侧
  { path: 'east-campus-road', stepPx: 30, offsetPx: 4.5, sides: [-1] }, // 校园东侧路西侧
];

const GATES = [
  // 校门沿对应道路弧长搜索合法落位：中心吸附路面中心、横梁垂直路向跨越，
  // 双柱必须避开绿地多边形与水体（秀坎涌在中环东路汇入广药路，交叉口附近不可放门）。
  // tRange 为搜索范围，prefer 为期望弧长位置（校门宜在校界入口处）。
  { id: 'gate-nw', label: '广中医路校门', path: 'gzy-road', tRange: [0.1, 0.9], prefer: 0.5, spanPx: 17, pillarH: 7.5 },
  { id: 'gate-se', label: '广药路校门', path: 'guangyao-road', tRange: [0.25, 0.9], prefer: 0.45, spanPx: 17, pillarH: 7.5 },
];

function inPoly(x, y, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
function nearPolyline(x, y, pts, dist) {
  for (let i = 0; i < pts.length - 1; i++) {
    const [x1, y1] = pts[i], [x2, y2] = pts[i + 1];
    const dx = x2 - x1, dy = y2 - y1;
    const len2 = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((x - x1) * dx + (y - y1) * dy) / len2));
    if (Math.hypot(x - (x1 + t * dx), y - (y1 + t * dy)) < dist) return true;
  }
  return false;
}
/** 沿折线取 t∈[0,1] 弧长位置点与单位切向 */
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

export function buildProps(layout) {
  const group = new THREE.Group();
  group.name = 'props';

  const outline = layout.campus?.outlinePx || [];
  const buildingPolys = (layout.buildings || []).map((b) => {
    if (b.footprintPx) return b.footprintPx;
    const [cx, cy] = b.centerPx, [w, h] = b.sizePx;
    const a = ((b.rotation || 0) * Math.PI) / 180;
    const cos = Math.cos(a), sin = Math.sin(a);
    return [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]].map(([px, py]) => [cx + px * cos - py * sin, cy + px * sin + py * cos]);
  });
  // 与 trees.js 相同的行道树采样规则（用于避让树位）
  const treePts = (layout.trees || []).map((t) => t.positionPx);
  const TREE_ROWS = [
    { path: 'hongmian', offsetPx: 8, stepPx: 22, sides: [1] },
    { path: 'xiangzhang', offsetPx: 8, stepPx: 24, sides: [-1] },
    { path: 'yaowang-south', offsetPx: 8, stepPx: 26, sides: [1] },
    { water: 'river-main', offsetPx: 14, stepPx: 34, sides: [1, -1] },
  ];
  for (const row of TREE_ROWS) {
    const src = row.path ? (layout.paths || []).find((p) => p.id === row.path) : (layout.water || []).find((w) => w.id === row.water);
    if (!src) continue;
    const pts = src.pointsPx;
    const halfWidth = (src.widthPx ?? 6) / 2;
    let acc = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      const [x1, y1] = pts[i], [x2, y2] = pts[i + 1];
      const segLen = Math.hypot(x2 - x1, y2 - y1);
      const dx = (x2 - x1) / segLen, dy = (y2 - y1) / segLen;
      for (let d = row.stepPx - acc; d < segLen; d += row.stepPx) {
        const px = x1 + dx * d, py = y1 + dy * d;
        for (const side of row.sides) {
          const off = (halfWidth + row.offsetPx) * side;
          treePts.push([px - dy * off, py + dx * off]);
        }
      }
      acc = (acc + segLen) % row.stepPx;
    }
  }

  const skybridgePolys = (layout.skybridges || []).map((sb) => {
    const [x1, y1] = sb.fromPx;
    const [x2, y2] = sb.toPx;
    const len = Math.hypot(x2 - x1, y2 - y1) || 1;
    const nx = -(y2 - y1) / len;
    const ny = (x2 - x1) / len;
    const hw = (sb.widthPx ?? 7) / 2 + 2;
    return [
      [x1 + nx * hw, y1 + ny * hw],
      [x2 + nx * hw, y2 + ny * hw],
      [x2 - nx * hw, y2 - ny * hw],
      [x1 - nx * hw, y1 - ny * hw],
    ];
  });
  const lampClear = (x, y) => {
    if (outline.length >= 3 && !inPoly(x, y, outline)) return false;
    for (const poly of skybridgePolys) if (inPoly(x, y, poly)) return false;
    for (const poly of buildingPolys) {
      const cx = poly.reduce((s, p) => s + p[0], 0) / poly.length;
      const cy = poly.reduce((s, p) => s + p[1], 0) / poly.length;
      const buffered = poly.map(([px, py]) => [cx + (px - cx) * 1.15 + Math.sign(px - cx) * 3, cy + (py - cy) * 1.15 + Math.sign(py - cy) * 3]);
      if (inPoly(x, y, buffered)) return false;
    }
    for (const w of layout.water || []) if (nearPolyline(x, y, w.pointsPx, w.widthPx / 2 + 3)) return false;
    for (const p of layout.paths || []) if (nearPolyline(x, y, p.pointsPx, p.widthPx / 2 + 1.5)) return false;
    for (const [tx, ty] of treePts) if (Math.hypot(x - tx, y - ty) < 6) return false;
    return true;
  };

  // —— 路灯采样（px 域）——
  const lamps = []; // { x, z, dirX, dirZ } 世界坐标 + 臂朝向（指向路中心）
  for (const row of LAMP_ROWS) {
    const src = (layout.paths || []).find((p) => p.id === row.path);
    if (!src) continue;
    const pts = src.pointsPx;
    const halfWidth = src.widthPx / 2;
    let acc = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      const [x1, y1] = pts[i], [x2, y2] = pts[i + 1];
      const segLen = Math.hypot(x2 - x1, y2 - y1);
      if (segLen < 1) continue;
      const dx = (x2 - x1) / segLen, dy = (y2 - y1) / segLen;
      for (let d = row.stepPx / 2 - acc; d < segLen; d += row.stepPx) {
        const px = x1 + dx * d, py = y1 + dy * d;
        for (const side of row.sides) {
          const off = (halfWidth + row.offsetPx) * side;
          const lx = px - dy * off, ly = py + dx * off;
          if (!lampClear(lx, ly)) continue;
          const [wx, wz] = pxToWorld(lx, ly);
          // 臂指向路中心：px 域侧向法向 (-dy, dx)*side 的反方向 → (dy*side, -dx*side)，
          // px→世界映射 (dx,dy)→(x,z)，故世界方向即 (dy*side, -dx*side)
          const dirX = dy * side, dirZ = -dx * side;
          lamps.push({ x: wx, z: wz, dirX, dirZ });
        }
      }
      acc = (acc + segLen) % row.stepPx;
    }
  }

  // —— InstancedMesh：杆 / 臂 / 灯头（3 draw call）——
  const poleMat = new THREE.MeshStandardMaterial({ color: 0xe6ece9, roughness: 0.4, metalness: 0.5 });
  poleMat.userData.themeKey = 'steel';
  const headMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5, emissive: 0xfff2cc, emissiveIntensity: 0.35 });
  headMat.userData.themeKey = 'steel';

  const POLE_H = 6.2;
  const poleGeo = new THREE.CylinderGeometry(0.12, 0.16, POLE_H, 6);
  const armGeo = new THREE.BoxGeometry(1.6, 0.12, 0.12);
  const headGeo = new THREE.BoxGeometry(0.9, 0.22, 0.4);

  const poles = new THREE.InstancedMesh(poleGeo, poleMat, lamps.length);
  const arms = new THREE.InstancedMesh(armGeo, poleMat, lamps.length);
  const heads = new THREE.InstancedMesh(headGeo, headMat, lamps.length);
  poles.castShadow = true;
  arms.castShadow = false;
  heads.castShadow = false;
  poles.userData.themeKey = 'steel';
  arms.userData.themeKey = 'steel';
  heads.userData.themeKey = 'steel';

  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  lamps.forEach((l, i) => {
    // 杆
    q.setFromAxisAngle(up, 0);
    m4.compose(new THREE.Vector3(l.x, POLE_H / 2, l.z), q, new THREE.Vector3(1, 1, 1));
    poles.setMatrixAt(i, m4);
    // 臂：从杆顶伸向路中心 1.6m（rotation.y=θ 把局部 +X 转到 (cosθ, -sinθ)）
    const ang = Math.atan2(-l.dirZ, l.dirX);
    q.setFromAxisAngle(up, ang);
    const ax = l.x + l.dirX * 0.8, az = l.z + l.dirZ * 0.8;
    m4.compose(new THREE.Vector3(ax, POLE_H - 0.1, az), q, new THREE.Vector3(1, 1, 1));
    arms.setMatrixAt(i, m4);
    // 灯头：臂末端
    const hx = l.x + l.dirX * 1.5, hz = l.z + l.dirZ * 1.5;
    m4.compose(new THREE.Vector3(hx, POLE_H - 0.28, hz), q, new THREE.Vector3(1, 1, 1));
    heads.setMatrixAt(i, m4);
  });
  poles.instanceMatrix.needsUpdate = true;
  arms.instanceMatrix.needsUpdate = true;
  heads.instanceMatrix.needsUpdate = true;
  group.add(poles, arms, heads);

  // —— 校门门楼：双柱 + 架空横梁 + 校名匾额（贴路缘、横梁下净空 ≥6m 不堵第一人称）——
  const gatePillarMat = new THREE.MeshStandardMaterial({ color: 0xc9c3b6, roughness: 0.9, map: getPavingTexture() });
  gatePillarMat.userData.themeKey = 'base';
  const gateBeamMat = new THREE.MeshStandardMaterial({ color: 0xf0ebe0, roughness: 0.8 });
  gateBeamMat.userData.themeKey = 'library';
  const gateRoofMat = new THREE.MeshStandardMaterial({ color: 0xb9b2a4, roughness: 0.9 });
  gateRoofMat.userData.themeKey = 'roof';

  for (const gate of GATES) {
    const src = (layout.paths || []).find((p) => p.id === gate.path);
    if (!src) continue;
    const halfSpan = pxToUnits(gate.spanPx) / 2;
    const spanPxHalf = gate.spanPx / 2;
    // 门柱净空校验（px 域）：避开水体（河半宽+2）、绿地多边形（外扩 2px）、建筑（外扩 3px）
    const pillarClear = (px, py) => {
      for (const w of layout.water || []) if (nearPolyline(px, py, w.pointsPx, w.widthPx / 2 + 2)) return false;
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
    };
    // 沿路弧长从期望位置向两侧交替搜索：中心在路面中心线上，双柱垂直路向偏移 ±halfSpan
    const [t0, t1] = gate.tRange;
    const mid = gate.prefer ?? (t0 + t1) / 2;
    let placed = null;
    let placedT = mid;
    for (let k = 0; k <= 40 && !placed; k++) {
      for (const t of k === 0 ? [mid] : [mid + k * 0.02, mid - k * 0.02]) {
        if (t < t0 || t > t1) continue;
        const at = pointAt(src.pointsPx, t);
        // 路法向（px 域）：(-dy, dx)；双柱落点
        const p1 = [at.x - at.dy * spanPxHalf, at.y + at.dx * spanPxHalf];
        const p2 = [at.x + at.dy * spanPxHalf, at.y - at.dx * spanPxHalf];
        if (pillarClear(p1[0], p1[1]) && pillarClear(p2[0], p2[1])) {
          placed = at;
          placedT = t;
          break;
        }
      }
    }
    if (!placed) continue; // 全段无合法落位则不放门（宁缺勿穿）
    const at = placed;
    const [gx, gz] = pxToWorld(at.x, at.y);
    const gg = new THREE.Group();
    gg.name = gate.id;
    gg.userData = { kind: 'prop', id: gate.id, label: gate.label, t: +placedT.toFixed(3), centerPx: [+at.x.toFixed(1), +at.y.toFixed(1)] };
    const pillarW = 1.6, pillarD = 1.6;
    for (const side of [-1, 1]) {
      const pillarGeo = boxUVsInMeters(new THREE.BoxGeometry(pillarW, gate.pillarH, pillarD), pillarW, gate.pillarH, pillarD);
      const pillar = new THREE.Mesh(pillarGeo, gatePillarMat);
      pillar.position.set(side * halfSpan, gate.pillarH / 2, 0);
      pillar.castShadow = true;
      pillar.userData.themeKey = 'base';
      gg.add(pillar);
      // 柱础
      const foot = new THREE.Mesh(new THREE.BoxGeometry(pillarW * 1.35, 0.8, pillarD * 1.35), gatePillarMat);
      foot.position.set(side * halfSpan, 0.4, 0);
      foot.castShadow = true;
      foot.userData.themeKey = 'base';
      gg.add(foot);
      // 柱顶帽
      const capP = new THREE.Mesh(new THREE.BoxGeometry(pillarW * 1.25, 0.5, pillarD * 1.25), gateRoofMat);
      capP.position.set(side * halfSpan, gate.pillarH + 0.25, 0);
      capP.castShadow = true;
      capP.userData.themeKey = 'roof';
      gg.add(capP);
    }
    // 架空横梁（下沿 6.2m，第一人称净空充足）
    const beam = new THREE.Mesh(new THREE.BoxGeometry(halfSpan * 2 + pillarW, 1.3, 1.2), gateBeamMat);
    beam.position.y = gate.pillarH - 0.6;
    beam.castShadow = true;
    beam.userData.themeKey = 'library';
    gg.add(beam);
    // 梁顶小坡檐
    const eave = new THREE.Mesh(new THREE.BoxGeometry(halfSpan * 2 + pillarW + 1.2, 0.4, 2.0), gateRoofMat);
    eave.position.y = gate.pillarH + 0.25;
    eave.castShadow = true;
    eave.userData.themeKey = 'roof';
    gg.add(eave);
    // 校名匾额（深色板，双面）
    const plaque = new THREE.Mesh(new THREE.BoxGeometry(halfSpan * 1.1, 0.9, 0.25), new THREE.MeshStandardMaterial({ color: 0x1f7f78, roughness: 0.5 }));
    plaque.material.userData.themeKey = 'glassFrame';
    plaque.position.set(0, gate.pillarH - 0.6, 0.75);
    plaque.userData.themeKey = 'glassFrame';
    gg.add(plaque);
    gg.position.set(gx, 0, gz);
    // 横梁（局部X）对齐路法向 (-dy, dx)（垂直路向）：
    // rotation.y=θ 把局部 +X 转到世界 (cosθ, -sinθ)，
    // 需 cosθ=-dy、-sinθ=dx → θ=atan2(-dx, -dy)
    gg.rotation.y = Math.atan2(-at.dx, -at.dy);
    group.add(gg);
  }

  group.userData.lampCount = lamps.length;
  return group;
}