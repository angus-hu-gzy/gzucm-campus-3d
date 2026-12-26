import * as THREE from 'three';
import { pxToWorld, pxToUnits } from '../utils/coord.js';
import { getPadTexture, getCampusTexture, getGrassTexture, getAsphaltTexture, getWaterTexture, getPavingTexture, boxUVsInMeters } from './textures.js';

const themeColors = {
  pad: 0xe6ebee,
  campus: 0xd4dcd6,
  water: 0x7faec6,
  path: 0xf7f3ea,
  green: 0xaecba8,
};

/** 把世界 XZ 多边形转成 Shape 点（x, y 平面；rotateX(-90°) 把 (x,y)→(x,-y)，故传入 (x,-z) 还原世界 +Z） */
function toShapePoints(points) {
  return points.map(([x, z]) => new THREE.Vector2(x, -z));
}

/** 水平面多边形（XZ 平面），带 themeKey；map 可选（ShapeGeometry UV=世界米坐标，贴图 repeat 按米换算） */
export function polyGeometry(points, y, color, themeKey, map = null) {
  const shape = new THREE.Shape(toShapePoints(points));
  const geo = new THREE.ShapeGeometry(shape);
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, y, 0);
  const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.95, metalness: 0 });
  if (map) mat.map = map;
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  if (themeKey) mesh.userData.themeKey = themeKey;
  return mesh;
}

/** 一条折线生成为有宽度的带状多边形（左右偏移点） */
export function ribbonGeometry(points, width) {
  const half = Math.max(width * 0.5, 0.6);
  const left = [];
  const right = [];
  for (let i = 0; i < points.length; i++) {
    const [x, z] = points[i];
    const [px, pz] = points[Math.max(0, i - 1)];
    const [nx, nz] = points[Math.min(points.length - 1, i + 1)];
    let dx = nx - px;
    let dz = nz - pz;
    const len = Math.hypot(dx, dz) || 1;
    dx /= len;
    dz /= len;
    const nx2 = -dz;
    const nz2 = dx;
    left.push([x + nx2 * half, z + nz2 * half]);
    right.push([x - nx2 * half, z - nz2 * half]);
  }
  return [...left, ...right.reverse()];
}

/** 生成校园基础场地（概览级）：底托、校区轮廓、绿地、水系、道路 */
export function buildTerrain(layout) {
  const group = new THREE.Group();
  group.name = 'terrain';

  // 底托（外围大地面只接收阴影不投射；材质 polygonOffset 把深度微推离共面层，防摩尔纹；
  // 极淡程序化网格+草地噪点微纹理消除"灰色塑料平板"感）
  const padMat = new THREE.MeshStandardMaterial({ color: themeColors.pad, roughness: 0.98, map: getPadTexture() });
  padMat.polygonOffset = true;
  padMat.polygonOffsetFactor = 1;
  padMat.polygonOffsetUnits = 1;
  const pad = new THREE.Mesh(new THREE.PlaneGeometry(2000, 2000), padMat);
  pad.rotation.x = -Math.PI / 2;
  pad.position.y = -0.02;
  pad.receiveShadow = true;
  pad.castShadow = false;
  pad.userData.themeKey = 'pad';
  group.add(pad);

  // 校区轮廓（混凝土/草皮混合微噪点）
  const outline = layout.campus.outlinePx.map(([px, py]) => pxToWorld(px, py));
  group.add(polyGeometry(outline, 0.02, themeColors.campus, 'campus', getCampusTexture()));

  // 绿地（receiveShadow=false：绿地不参与阴影采样，根除远景大斜视角下的阴影条纹/acne）
  for (const g of layout.greenZones || []) {
    const pts = g.pointsPx.map(([px, py]) => pxToWorld(px, py));
    const lawn = polyGeometry(pts, 0.06, themeColors.green, 'green', getGrassTexture());
    lawn.receiveShadow = false;
    group.add(lawn);
    // 药王山：2 层低多边形台地绿坡（向质心逐级内缩抬升，增强中部起伏；
    // 占地不出绿地多边形，不侵占道路/同心园/博物馆）
    if (g.id === 'green-yaowang') {
      const cx = pts.reduce((s, p) => s + p[0], 0) / pts.length;
      const cz = pts.reduce((s, p) => s + p[1], 0) / pts.length;
      const tiers = [
        { scale: 0.72, y: 0.1, h: 3.1 },
        { scale: 0.45, y: 3.4, h: 2.8 },
      ];
      for (const t of tiers) {
        const ring = pts.map(([x, z]) => new THREE.Vector2(cx + (x - cx) * t.scale, -(cz + (z - cz) * t.scale)));
        const geo = new THREE.ExtrudeGeometry(new THREE.Shape(ring), { depth: t.h, bevelEnabled: false });
        geo.rotateX(-Math.PI / 2); // (x,-z) 经 rotateX(-90°) → (x,+z)，挤出方向 → +Y
        const tm = new THREE.MeshStandardMaterial({ color: themeColors.green, roughness: 0.95 });
        tm.polygonOffset = true;
        tm.polygonOffsetFactor = -1;
        tm.polygonOffsetUnits = -1;
        const m = new THREE.Mesh(geo, tm);
        m.position.y = t.y;
        m.castShadow = false; // 台地不投影也不接收阴影，消除远景斜视条纹
        m.receiveShadow = false;
        m.userData.themeKey = 'green';
        group.add(m);
      }
    }
  }

  // 水系（不投影只接收；polygonOffset 与绿地/路面深度分离，消除远景斜视条纹；
  // 程序化水波纹贴图 UV 缓慢滚动 → 河水流动感，tickWater 由渲染循环驱动）
  for (const w of layout.water || []) {
    const pts = w.pointsPx.map(([px, py]) => pxToWorld(px, py));
    const mesh = polyGeometry(ribbonGeometry(pts, pxToUnits(w.widthPx)), 0.10, themeColors.water, 'water', getWaterTexture());
    mesh.castShadow = false;
    mesh.material.roughness = 0.25;
    mesh.material.metalness = 0.15;
    mesh.material.envMapIntensity = 1.1;
    mesh.material.polygonOffset = true;
    mesh.material.polygonOffsetFactor = -1;
    mesh.material.polygonOffsetUnits = -1;
    group.add(mesh);
  }

  // 道路（沥青微颗粒纹理；主干道颗粒更明显）
  for (const p of layout.paths || []) {
    const pts = p.pointsPx.map(([px, py]) => pxToWorld(px, py));
    const road = polyGeometry(ribbonGeometry(pts, pxToUnits(p.widthPx)), 0.14, themeColors.path, 'path', getAsphaltTexture());
    road.material.roughness = 0.92;
    group.add(road);
  }

  // 主干道/校内主路中心白色虚线：逐段沿道路中心折线铺设（dash 4m / gap 4m，宽 0.5m）。
  // 几何直接按段方向构造四角（不用 rotation.y，杜绝旋转约定错位）；
  // 与水体/绿地/建筑相交的 dash 逐个剔除，绝不穿过草坪、楼群或河面。
  const dashMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8 });
  dashMat.userData.themeKey = 'stripe';
  dashMat.polygonOffset = true;
  dashMat.polygonOffsetFactor = -1;
  dashMat.polygonOffsetUnits = -1;
  const MARKED_ROADS = new Set(['hongmian', 'zhonghuan-east', 'gzy-road', 'waihuan-east', 'guangyao-road']);
  const inPolyXZ = (x, z, poly) => {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [xi, zi] = poly[i], [xj, zj] = poly[j];
      if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
    }
    return inside;
  };
  const nearPolylineXZ = (x, z, pts, dist) => {
    for (let i = 0; i < pts.length - 1; i++) {
      const [x1, z1] = pts[i], [x2, z2] = pts[i + 1];
      const dx = x2 - x1, dz = z2 - z1;
      const len2 = dx * dx + dz * dz || 1;
      const t = Math.max(0, Math.min(1, ((x - x1) * dx + (z - z1) * dz) / len2));
      if (Math.hypot(x - (x1 + t * dx), z - (z1 + t * dz)) < dist) return true;
    }
    return false;
  };
  const waterWorld = (layout.water || []).map((w) => ({ pts: w.pointsPx.map(([px, py]) => pxToWorld(px, py)), half: pxToUnits(w.widthPx) / 2 }));
  const greenWorld = (layout.greenZones || []).map((g) => g.pointsPx.map(([px, py]) => pxToWorld(px, py)));
  const buildingWorld = (layout.buildings || []).map((b) => {
    const ring = b.footprintPx || (() => {
      const [cx, cy] = b.centerPx, [w, h] = b.sizePx;
      const a = ((b.rotation || 0) * Math.PI) / 180;
      const cos = Math.cos(a), sin = Math.sin(a);
      return [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]].map(([px, py]) => [cx + px * cos - py * sin, cy + px * sin + py * cos]);
    })();
    return ring.map(([px, py]) => pxToWorld(px, py));
  });
  const dashClear = (x, z) => {
    for (const w of waterWorld) if (nearPolylineXZ(x, z, w.pts, w.half + 2)) return false;
    for (const poly of greenWorld) if (inPolyXZ(x, z, poly)) return false;
    for (const poly of buildingWorld) if (inPolyXZ(x, z, poly)) return false;
    return true;
  };
  for (const p of layout.paths || []) {
    if (!MARKED_ROADS.has(p.id)) continue;
    const pts = p.pointsPx.map(([px, py]) => pxToWorld(px, py));
    for (let i = 0; i < pts.length - 1; i++) {
      const [x1, z1] = pts[i];
      const [x2, z2] = pts[i + 1];
      const len = Math.hypot(x2 - x1, z2 - z1);
      if (len < 6) continue;
      const dx = (x2 - x1) / len, dz = (z2 - z1) / len; // 段方向单位向量
      const nx = -dz, nz = dx;                          // 法向
      const halfW = 0.25, halfL = 2;
      for (let d = 4; d < len - 2; d += 8) {
        const cxp = x1 + dx * d, czp = z1 + dz * d;
        if (!dashClear(cxp, czp)) continue;
        // 四角直接按方向构造（中心 ± 半长*方向 ± 半宽*法向），无旋转歧义
        const corners = [
          [cxp - dx * halfL + nx * halfW, czp - dz * halfL + nz * halfW],
          [cxp + dx * halfL + nx * halfW, czp + dz * halfL + nz * halfW],
          [cxp + dx * halfL - nx * halfW, czp + dz * halfL - nz * halfW],
          [cxp - dx * halfL - nx * halfW, czp - dz * halfL - nz * halfW],
        ];
        const geo = new THREE.ShapeGeometry(new THREE.Shape(corners.map(([x, z]) => new THREE.Vector2(x, -z))));
        geo.rotateX(-Math.PI / 2);
        geo.translate(0, 0.2, 0);
        const dash = new THREE.Mesh(geo, dashMat);
        dash.receiveShadow = true;
        dash.userData.themeKey = 'stripe';
        group.add(dash);
      }
    }
  }

  // 人行小桥（秀坎涌过河通道，简约白模：桥面 + 两侧栏杆，全部挂 themeKey）
  for (const br of layout.bridges || []) {
    const [x, z] = pxToWorld(br.centerPx[0], br.centerPx[1]);
    const len = pxToUnits(br.lengthPx ?? 24);
    const wid = pxToUnits(br.widthPx ?? 5);
    const rot = (-(br.rotation ?? 0) * Math.PI) / 180;
    const bg = new THREE.Group();
    const deckGeo = boxUVsInMeters(new THREE.BoxGeometry(wid, 0.6, len), wid, 0.6, len);
    const deck = new THREE.Mesh(deckGeo, new THREE.MeshStandardMaterial({ color: 0xf2efe6, roughness: 0.9, map: getPavingTexture() }));
    deck.position.y = 1.1;
    deck.castShadow = true;
    deck.receiveShadow = true;
    deck.userData.themeKey = 'plaza';
    bg.add(deck);
    for (const sx of [-1, 1]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.35, 1.0, len * 0.98), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.7 }));
      rail.position.set(sx * (wid / 2 - 0.2), 1.95, 0); // 栏杆底 1.45 与桥面顶 1.4 离缝 0.05
      rail.castShadow = true;
      rail.userData.themeKey = 'railing';
      bg.add(rail);
    }
    bg.position.set(x, 0, z);
    bg.rotation.y = rot;
    bg.userData = { kind: 'bridge', id: br.id };
    group.add(bg);
  }

  return group;
}
