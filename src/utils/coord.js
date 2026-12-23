/**
 * 坐标换算：把官网平面图上的像素坐标换算成场景坐标（Three.js 世界，Y 向上，XZ 平面）。
 *
 * 约定：
 *  - 地图尺寸按官网 900×644 像素。
 *  - 场景原点在地图中心（450, 322）。
 *  - scale 为 每像素对应多少场景单位，M1 取 0.45（估算，待校正）。
 *    → 约 900px * 0.45 = 405 单位宽，符合一个校区的概览尺度。
 */
export const MAP = {
  width: 900,
  height: 644,
  originPx: { x: 450, y: 322 },
  scale: 0.42,
};

/** 像素点 → 场景 [x, z] */
export function pxToWorld(px, py) {
  return [(px - MAP.originPx.x) * MAP.scale, (py - MAP.originPx.y) * MAP.scale];
}

/** 像素坐标数组 → 场景点数组 */
export function pxRingToWorld(points) {
  return points.map(([px, py]) => {
    const [x, z] = pxToWorld(px, py);
    return [x, z];
  });
}

/** 点是否在多边形内（XZ 平面，奇偶规则） */
export function pointInPolygon(x, z, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i];
    const [xj, zj] = poly[j];
    const intersect = zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

/** 像素长度 → 场景长度 */
export function pxToUnits(len) {
  return len * MAP.scale;
}

export { MAP as MAP_INFO };
