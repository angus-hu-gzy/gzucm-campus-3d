import * as THREE from 'three';
import { pxToWorld, pxToUnits } from '../utils/coord.js';

const themeColors = {
  pad: 0xe6ebee,
  campus: 0xd4dcd6,
  water: 0x7faec6,
  path: 0xf7f3ea,
  green: 0xaecba8,
};

/** 把世界 XZ 多边形转成 Shape 点（x, y 平面；rotateX(-90°) 后 (x, y) -> (x, z)） */
function toShapePoints(points) {
  return points.map(([x, z]) => new THREE.Vector2(x, z));
}

/** 水平面多边形（XZ 平面），带 themeKey */
export function polyGeometry(points, y, color, themeKey) {
  const shape = new THREE.Shape(toShapePoints(points));
  const geo = new THREE.ShapeGeometry(shape);
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, y, 0);
  const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.95, metalness: 0 });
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

  // 底托
  const pad = new THREE.Mesh(
    new THREE.PlaneGeometry(2000, 2000),
    new THREE.MeshStandardMaterial({ color: themeColors.pad, roughness: 0.98 })
  );
  pad.rotation.x = -Math.PI / 2;
  pad.position.y = -0.02;
  pad.receiveShadow = true;
  pad.userData.themeKey = 'pad';
  group.add(pad);

  // 校区轮廓
  const outline = layout.campus.outlinePx.map(([px, py]) => pxToWorld(px, py));
  group.add(polyGeometry(outline, 0.02, themeColors.campus, 'campus'));

  // 绿地
  for (const g of layout.greenZones || []) {
    const pts = g.pointsPx.map(([px, py]) => pxToWorld(px, py));
    group.add(polyGeometry(pts, 0.06, themeColors.green, 'green'));
  }

  // 水系
  for (const w of layout.water || []) {
    const pts = w.pointsPx.map(([px, py]) => pxToWorld(px, py));
    group.add(polyGeometry(ribbonGeometry(pts, pxToUnits(w.widthPx)), 0.10, themeColors.water, 'water'));
  }

  // 道路
  for (const p of layout.paths || []) {
    const pts = p.pointsPx.map(([px, py]) => pxToWorld(px, py));
    group.add(polyGeometry(ribbonGeometry(pts, pxToUnits(p.widthPx)), 0.14, themeColors.path, 'path'));
  }

  return group;
}
