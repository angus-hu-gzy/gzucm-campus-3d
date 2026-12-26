import * as THREE from 'three';
import { pxToWorld, pxToUnits } from '../utils/coord.js';

/**
 * 概览级树木：树干 + 2~3 簇错落低多边形树冠。
 * 几何体/材质全共享（3 档树冠尺寸 × 1 树干），控制 draw call 与内存；
 * 行道树沿路侧偏移生成，避开路面/水体/建筑（生成时做碰撞过滤）。
 */
export function buildTrees(layout) {
  const group = new THREE.Group();
  group.name = 'trees';

  // 绿化密集区名单（正射图逐点读图，全部位于校园绿地内）
  const data = layout.trees || [
    // 药王山
    { id: 't1', positionPx: [470, 265], height: 9, radius: 4.5 },
    { id: 't2', positionPx: [495, 255], height: 8, radius: 4.0 },
    { id: 't3', positionPx: [520, 260], height: 10, radius: 5.0 },
    { id: 't4', positionPx: [540, 280], height: 9, radius: 4.6 },
    { id: 't5', positionPx: [530, 305], height: 8, radius: 4.2 },
    { id: 't6', positionPx: [500, 315], height: 9, radius: 4.4 },
    { id: 't7', positionPx: [475, 315], height: 8, radius: 4.0 },
    { id: 't8', positionPx: [460, 290], height: 8, radius: 4.2 },
    { id: 't9', positionPx: [485, 285], height: 9, radius: 4.5 },
    { id: 't10', positionPx: [510, 290], height: 8, radius: 4.0 },
    // 教学楼A栋东侧绿地
    { id: 't11', positionPx: [600, 215], height: 9, radius: 4.4 },
    { id: 't12', positionPx: [625, 205], height: 8, radius: 4.0 },
    { id: 't13', positionPx: [645, 225], height: 9, radius: 4.4 },
    { id: 't14', positionPx: [635, 250], height: 8, radius: 4.2 },
    { id: 't15', positionPx: [610, 255], height: 8, radius: 4.0 },
    // 大会堂南草坪
    { id: 't16', positionPx: [485, 350], height: 8, radius: 4.0 },
    { id: 't17', positionPx: [505, 350], height: 9, radius: 4.4 },
    { id: 't18', positionPx: [515, 370], height: 8, radius: 4.0 },
    { id: 't19', positionPx: [495, 378], height: 9, radius: 4.4 },
    // 红棉路北侧绿地
    { id: 't20', positionPx: [540, 75], height: 8, radius: 4.0 },
    { id: 't21', positionPx: [565, 65], height: 8, radius: 4.2 },
    { id: 't22', positionPx: [590, 70], height: 9, radius: 4.2 },
    { id: 't23', positionPx: [600, 85], height: 8, radius: 4.0 },
    { id: 't24', positionPx: [555, 90], height: 8, radius: 4.0 },
  ];

  // —— 行道树：沿红棉路/香樟路/秀坎涌两岸/药王山周边按间距采样，侧向偏移避开路面/水体 ——
  const streetRows = [
    { path: 'hongmian', offsetPx: 8, stepPx: 22, sides: [1] },        // 红棉路南侧
    { path: 'xiangzhang', offsetPx: 8, stepPx: 24, sides: [-1] },     // 香樟路西侧
    { path: 'yaowang-south', offsetPx: 8, stepPx: 26, sides: [1] },   // 药王山南缘路南侧
    { water: 'river-main', offsetPx: 14, stepPx: 34, sides: [1, -1] },// 秀坎涌两岸
  ];
  let streetIdx = 0;
  for (const row of streetRows) {
    const src = row.path
      ? (layout.paths || []).find((p) => p.id === row.path)
      : (layout.water || []).find((w) => w.id === row.water);
    if (!src) continue;
    const pts = src.pointsPx;
    const halfWidth = (src.widthPx ?? 6) / 2;
    // 沿折线按弧长采样
    let acc = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      const [x1, y1] = pts[i];
      const [x2, y2] = pts[i + 1];
      const segLen = Math.hypot(x2 - x1, y2 - y1);
      const dx = (x2 - x1) / segLen, dy = (y2 - y1) / segLen;
      for (let d = row.stepPx - acc; d < segLen; d += row.stepPx) {
        const px = x1 + dx * d, py = y1 + dy * d;
        for (const side of row.sides) {
          const off = (halfWidth + row.offsetPx) * side;
          const tx = px - dy * off, ty = py + dx * off;
          data.push({ id: `s${streetIdx++}`, positionPx: [tx, ty], height: 7.5, radius: 3.4 });
        }
      }
      acc = (acc + segLen) % row.stepPx;
    }
  }

  // —— 位置过滤：避开建筑轮廓（含 footprint）/水面/道路面/校园边界外 ——
  const inPoly = (x, y, poly) => {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [xi, yi] = poly[i], [xj, yj] = poly[j];
      if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  };
  const nearPolyline = (x, y, pts, dist) => {
    for (let i = 0; i < pts.length - 1; i++) {
      const [x1, y1] = pts[i], [x2, y2] = pts[i + 1];
      const dx = x2 - x1, dy = y2 - y1;
      const len2 = dx * dx + dy * dy || 1;
      const t = Math.max(0, Math.min(1, ((x - x1) * dx + (y - y1) * dy) / len2));
      if (Math.hypot(x - (x1 + t * dx), y - (y1 + t * dy)) < dist) return true;
    }
    return false;
  };
  const buildingPolys = (layout.buildings || []).map((b) => {
    if (b.footprintPx) return b.footprintPx;
    const [cx, cy] = b.centerPx, [w, h] = b.sizePx;
    const a = ((b.rotation || 0) * Math.PI) / 180;
    const cos = Math.cos(a), sin = Math.sin(a);
    return [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]].map(([px, py]) => [cx + px * cos - py * sin, cy + px * sin + py * cos]);
  });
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
  const outline = layout.campus?.outlinePx || [];
  const isClear = (x, y) => {
    if (outline.length >= 3 && !inPoly(x, y, outline)) return false;
    for (const poly of skybridgePolys) if (inPoly(x, y, poly)) return false;
    for (const poly of buildingPolys) {
      // 建筑外扩 4px 缓冲
      const cx = poly.reduce((s, p) => s + p[0], 0) / poly.length;
      const cy = poly.reduce((s, p) => s + p[1], 0) / poly.length;
      const buffered = poly.map(([px, py]) => [cx + (px - cx) * 1.15 + Math.sign(px - cx) * 3, cy + (py - cy) * 1.15 + Math.sign(py - cy) * 3]);
      if (inPoly(x, y, buffered)) return false;
    }
    for (const w of layout.water || []) if (nearPolyline(x, y, w.pointsPx, w.widthPx / 2 + 3)) return false;
    for (const p of layout.paths || []) if (nearPolyline(x, y, p.pointsPx, p.widthPx / 2 + 2)) return false;
    return true;
  };

  // —— 共享几何/材质（draw call 友好）——
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x9c7b5a, roughness: 0.9 });
  trunkMat.userData.themeKey = 'wood';
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x7eaa6b, roughness: 0.85 });
  leafMat.userData.themeKey = 'green';
  const trunkGeo = new THREE.CylinderGeometry(0.9, 1.1, 1, 6); // 单位高，实例缩放
  const crownGeo = new THREE.IcosahedronGeometry(1, 0);        // 单位半径，实例缩放

  for (const t of data) {
    if (!isClear(t.positionPx[0], t.positionPx[1])) continue;
    const [x, z] = pxToWorld(t.positionPx[0], t.positionPx[1]);
    const height = pxToUnits(t.height);
    const radius = pxToUnits(t.radius);

    const trunk = new THREE.Mesh(trunkGeo, trunkMat);
    trunk.scale.set(1, height * 0.5, 1);
    trunk.position.set(x, height * 0.25, z);
    trunk.castShadow = true;
    trunk.userData.themeKey = 'wood';
    group.add(trunk);

    // 2~3 簇错落树冠（主冠 + 侧上小冠 + 可选侧下小冠；确定性伪随机避免每帧变化）
    const seed = t.positionPx[0] * 7 + t.positionPx[1] * 13;
    const clusters = [
      { dx: 0, dy: height * 0.72, dz: 0, r: radius, sy: 1.2 },
      { dx: radius * 0.55, dy: height * 0.88, dz: radius * 0.2 * ((seed % 3) - 1), r: radius * 0.62, sy: 1.05 },
    ];
    if (seed % 2 === 0) clusters.push({ dx: -radius * 0.5, dy: height * 0.58, dz: radius * 0.35, r: radius * 0.5, sy: 0.95 });
    for (const c of clusters) {
      const leaf = new THREE.Mesh(crownGeo, leafMat);
      leaf.scale.set(c.r, c.r * c.sy, c.r);
      leaf.position.set(x + c.dx, c.dy, z + c.dz);
      leaf.rotation.y = (seed % 7) * 0.4;
      leaf.castShadow = true;
      leaf.userData.themeKey = 'green';
      group.add(leaf);
    }
  }

  return group;
}