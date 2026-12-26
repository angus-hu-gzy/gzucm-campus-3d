/**
 * 坐标换算：把 OSM 正射平面图（Zoom 17，1024×720，中心 23.060400,113.399205）上的像素坐标
 * 换算成场景坐标（Three.js 世界，Y 向上，XZ 平面）与真实经纬度。
 *
 * 约定（与真实地理一致）：
 *  - 正射图上北下南、左西右东；截图 1 px ≈ 1.099 m 地面距离（Web Mercator@lat 23.06°）。
 *  - 场景 +X = 东，−Z = 北（Three.js 相机默认朝 −Z），所以 px 向右 → +X，py 向下（南）→ +Z。
 *  - 地图中心 (512, 360) 对应世界原点；缩放系数 SCENE_METERS_PER_METER 把米换成场景单位，
 *    1 米 = 1 场景单位（便于理解和碰撞半径），校园约 1000 m × 600 m。
 *  - 旧的官网示意图（900×644）坐标通过 OLD_MAP 兼容导出，仅作备份。
 */
export const MAP = {
  width: 1024,
  height: 720,
  originPx: { x: 512, y: 360 },
  /** 每个截图像素对应的地面米数（Web Mercator z=17 @ lat 23.0604） */
  metersPerPixel: 1.099,
  /** 场景单位：1 单位 = 1 米 */
  scale: 1.099,
  // 真实地理基准
  centerLat: 23.0604,
  centerLng: 113.399205,
  zoom: 17,
};

const DEG_PER_PX_LNG = 360 / (256 * 2 ** MAP.zoom);
const DEG_PER_PX_LAT = DEG_PER_PX_LNG / Math.cos((MAP.centerLat * Math.PI) / 180);

/** 截图像素 → 场景 [x, z]（x 向东 → +X，y 向南 → +Z） */
export function pxToWorld(px, py) {
  return [(px - MAP.originPx.x) * MAP.scale, (py - MAP.originPx.y) * MAP.scale];
}

/** 截图像素 → 经纬度 {lat, lng}（上北下南，经度向东增加、纬度向北增加）
 *  注意：截图基准为 OSM 渲染像素（局部等距近似），纬度用中心纬度线性换算；
 *  与标准 Mercator 瓦片有 ~4% 纬度尺度差，OSM polygon 对齐见 scripts/osm-footprints.mjs 的锚点配准。 */
export function pxToLatLng(px, py) {
  return {
    lat: MAP.centerLat + (MAP.originPx.y - py) * DEG_PER_PX_LAT,
    lng: MAP.centerLng + (px - MAP.originPx.x) * DEG_PER_PX_LNG,
  };
}

/** 经纬度 → 截图像素 */
export function latLngToPx(lat, lng) {
  return [
    MAP.originPx.x + (lng - MAP.centerLng) / DEG_PER_PX_LNG,
    MAP.originPx.y - (lat - MAP.centerLat) / DEG_PER_PX_LAT,
  ];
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

/** 点是否在多边形内，或距任一边小于 pad（XZ 平面） */
export function pointInOrNearPolygon(x, z, poly, pad = 0) {
  if (!poly || poly.length < 3) return false;
  if (pointInPolygon(x, z, poly)) return true;
  if (pad <= 0) return false;
  const padSq = pad * pad;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [ax, az] = poly[j];
    const [bx, bz] = poly[i];
    const vx = bx - ax;
    const vz = bz - az;
    const lenSq = vx * vx + vz * vz;
    let t = lenSq > 0 ? ((x - ax) * vx + (z - az) * vz) / lenSq : 0;
    if (t < 0) t = 0;
    else if (t > 1) t = 1;
    const dx = x - (ax + t * vx);
    const dz = z - (az + t * vz);
    if (dx * dx + dz * dz < padSq) return true;
  }
  return false;
}

/** 像素长度 → 场景长度（米） */
export function pxToUnits(len) {
  return len * MAP.scale;
}

/** 场景长度（米） */
export function unitsToMeters(u) {
  return u;
}

/** 旧官网示意图（900×644）换算，仅兼容备份数据用 */
export const OLD_MAP = {
  width: 900,
  height: 644,
  originPx: { x: 450, y: 322 },
  scale: 0.42,
};
export function oldPxToWorld(px, py) {
  return [(px - OLD_MAP.originPx.x) * OLD_MAP.scale, (py - OLD_MAP.originPx.y) * OLD_MAP.scale];
}

export { MAP as MAP_INFO };
