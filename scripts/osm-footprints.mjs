// OSM 建筑 polygon → layout.json footprintPx 升级脚本
// 思路参考 city-sandbox/scripts/osm-to-local-meters.py（WGS84→局部切平面米制，X东Z南），
// 再用"锚点建筑配准"把米制坐标映射到本项目正射截图像素基准：
// 截图为 OSM 渲染图（纬度方向与标准 Mercator 有 ~4% 尺度差），直接 latLngToPx 会漂移；
// 用 图书馆/博物馆/大会堂 等已人工校准的建筑 centroid 做最小二乘相似变换（scale+平移，无旋转）消除系统差。
// 用法: node scripts/osm-footprints.mjs <overpass.json> [--apply]
import fs from 'node:fs';

const EARTH_R = 6378137.0;
const LAT0 = 23.0604, LON0 = 113.399205;
const COS0 = Math.cos((LAT0 * Math.PI) / 180);
const toLocal = (lat, lon) => [
  ((lon - LON0) * Math.PI / 180) * EARTH_R * COS0,   // X 向东
  -((lat - LAT0) * Math.PI / 180) * EARTH_R,          // Z 向南
];

const inputPath = process.argv[2];
const apply = process.argv.includes('--apply');
const raw = JSON.parse(fs.readFileSync(inputPath, 'utf8'));
const layout = JSON.parse(fs.readFileSync('public/data/layout.json', 'utf8'));

const nodes = new Map();
for (const el of raw.elements) if (el.type === 'node') nodes.set(el.id, [el.lat, el.lon]);

// OSM way → 本项目建筑 id 映射（OSM"工科楼"即本项目"医工楼"）
const WAY_MAP = {
  306989512: 'b-gongke',      // 工科楼（U形）→ 医工楼
  306989515: 'b-jiaoxue',     // 教学楼A栋（折线连体）
  306989521: 'b-dahuitang',   // 大会堂（圆角体）
  306989517: 'b-zhenjiu',     // 针灸楼（L形）
  306989518: 'b-yike',        // 医科楼（阶梯状）
  306989513: 'b-weiming2',    // 东北翼斜楼
  306989514: 'b-weiming3',    // 西北C形楼
  306989509: 'b-xinyao',      // 新药开发研究中心
  306989455: 'b-jichu',       // 基础楼
  306989460: 'b-jiepo',       // 解剖楼
  306989446: 'b-jingli',      // 经管楼
  306989516: 'b-bangong',     // 办公楼
  255393903: 'b-huli',        // 护理楼
  306989519: 'b-guojixueyuan',// 国际学院
  306989520: 'b-guoji',       // 国际楼
  306989478: 'b-yaoke3',
  306989486: 'b-yaoke2',
  306989498: 'b-yaoke1',
};
// b-weiming1（西南C形楼）OSM 无名，way 306989533 是 sports_centre（体育馆）不映射

const ways = new Map();
for (const el of raw.elements) if (el.type === 'way') ways.set(el.id, el);

/** way → 局部米制环（去闭合点） */
function wayRingLocal(way) {
  let pts = way.nodes.map((nid) => nodes.get(nid)).filter(Boolean).map(([lat, lon]) => toLocal(lat, lon));
  if (pts.length > 1) {
    const [fx, fy] = pts[0];
    const [lx, ly] = pts[pts.length - 1];
    if (Math.hypot(fx - lx, fy - ly) < 0.05) pts = pts.slice(0, -1);
  }
  return pts;
}
const centroid = (pts) => [pts.reduce((s, p) => s + p[0], 0) / pts.length, pts.reduce((s, p) => s + p[1], 0) / pts.length];

// —— 对齐策略：OSM 形状 + 逐建筑 bbox 中心锚定 + 适配缩放 ——
// 截图与 OSM 标准渲染存在非均匀偏差（全局变换残差 25px+），全局对齐不可靠。
// 每栋建筑：polygon 形状取 OSM 真值；位置锚定到已校准 centerPx；
// 若 OSM bbox 大于已校准 sizePx（人工读图多为建筑核心体块），按比例收缩适配已校准占地，
// 保证不破坏既有防穿模/轮廓/岸线校验体系；OSM bbox 更小时保持真实尺寸（建筑本来就小）。
const S = 1 / 1.099;

const report = [];
for (const [wayId, bid] of Object.entries(WAY_MAP)) {
  const way = ways.get(Number(wayId));
  const b = layout.buildings.find((x) => x.id === bid);
  if (!way || !b) { report.push(`SKIP ${bid}: way/建筑缺失`); continue; }
  const local = wayRingLocal(way);
  const xs0 = local.map((p) => p[0]);
  const ys0 = local.map((p) => p[1]);
  const bcx = (Math.min(...xs0) + Math.max(...xs0)) / 2;
  const bcy = (Math.min(...ys0) + Math.max(...ys0)) / 2;
  const wPx = (Math.max(...xs0) - Math.min(...xs0)) * S;
  const hPx = (Math.max(...ys0) - Math.min(...ys0)) * S;
  // 适配缩放：OSM bbox 超出已校准占地时等比收缩（取两轴较小比例，保持形状）
  const fit = Math.min(1, b.sizePx[0] / wPx, b.sizePx[1] / hPx);
  let ring = local.map((p) => [
    Math.round((b.centerPx[0] + (p[0] - bcx) * S * fit) * 10) / 10,
    Math.round((b.centerPx[1] + (p[1] - bcy) * S * fit) * 10) / 10,
  ]);
  const xs = ring.map((p) => p[0]);
  const ys = ring.map((p) => p[1]);
  const w = Math.max(...xs) - Math.min(...xs), h = Math.max(...ys) - Math.min(...ys);
  report.push(`${bid} (${b.label}): ${ring.length} 点, ${w.toFixed(0)}×${h.toFixed(0)}px (fit=${fit.toFixed(2)}) @ (${b.centerPx})`);
  if (apply) {
    b.footprintPx = ring;
    b.footprintSource = `osm:way/${wayId}`;
    // sizePx/centerPx 保持已校准值（polygon 已适配其中）；rotation 归零（polygon 含真实朝向）
    b.rotation = 0;
  }
}
console.log(report.join('\n'));
if (apply) {
  layout.meta.basis += ' 18 栋建筑已挂 OSM 真实 footprintPx（Overpass way polygon → 局部米制形状，逐建筑锚定到已校准 centerPx；来源标注 footprintSource）。';
  fs.writeFileSync('public/data/layout.json', JSON.stringify(layout, null, 2) + '\n');
  console.log('\nAPPLIED -> public/data/layout.json');
}