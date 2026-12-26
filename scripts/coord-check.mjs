// 校验正射基准下的坐标换算（coord.js）。
// 用法: node scripts/coord-check.mjs
import * as THREE from 'three';
import fs from 'node:fs';
import { MAP, pxToWorld, pxToLatLng, latLngToPx, oldPxToWorld } from '../src/utils/coord.js';

let fail = 0;
const expect = (cond, msg) => {
  if (cond) console.log('PASS ', msg);
  else { console.log('FAIL ', msg); fail++; }
};

// 1. 地图中心
const [cx, cz] = pxToWorld(MAP.width / 2, MAP.height / 2);
expect(Math.abs(cx) < 1e-6 && Math.abs(cz) < 1e-6, `地图中心 (dx=${cx.toFixed(3)}, dz=${cz.toFixed(3)})`);

// 2. 东 = +X；北 = -Z
const [ex, ez] = pxToWorld(MAP.originPx.x + 100, MAP.originPx.y);
const [nx, nz] = pxToWorld(MAP.originPx.x, MAP.originPx.y - 100);
expect(ex > 0 && Math.abs(ez) < 1e-6, `向右（东）→ +X：${ex.toFixed(2)}, ${ez}`);
expect(Math.abs(nx) < 1e-6 && nz < 0, `向上（北）→ -Z：${nx}, ${nz.toFixed(2)}`);

// 3. 尺度：1px = 1.099 m（Web Mercator z17 @ lat 23.0604）
expect(Math.abs(MAP.scale - 1.099) < 1e-6, `scale=1.099 场景单位/像素（真实米尺度）`);
const d100 = Math.hypot(pxToWorld(612, 360)[0] - pxToWorld(512, 360)[0], pxToWorld(612, 360)[1] - pxToWorld(512, 360)[1]);
expect(Math.abs(d100 - 109.9) < 0.01, `100px ≈ ${d100.toFixed(2)} m`);
expect(Math.abs(ez) < 1e-6, '东 100px 时 z≈0');

// 4. 经纬度换算：中心 = (23.0604, 113.399205)，向东经度增、向北纬度增
const c = pxToLatLng(512, 360);
expect(Math.abs(c.lat - 23.0604) < 1e-6 && Math.abs(c.lng - 113.399205) < 1e-6, `中心经纬度 ${c.lat}, ${c.lng}`);
const east = pxToLatLng(612, 360);
const north = pxToLatLng(512, 260);
expect(east.lng > c.lng && Math.abs(east.lat - c.lat) < 1e-6, `东邻经度增：${east.lng.toFixed(6)}`);
expect(north.lat > c.lat && Math.abs(north.lng - c.lng) < 1e-6, `北邻纬度增：${north.lat.toFixed(6)}`);

// 5. 往返一致
const [rx, ry] = latLngToPx(pxToLatLng(640, 305).lat, pxToLatLng(640, 305).lng);
expect(Math.abs(rx - 640) < 1e-6 && Math.abs(ry - 305) < 1e-6, `像素→经纬度→像素 往返 ${rx.toFixed(2)}, ${ry.toFixed(2)}`);

// 6. 校园相对方位（OSM z17 正射图逐点读数，已与需求方确认）：图书馆在博物馆东偏北，河道在博物馆东侧
const layout = JSON.parse(fs.readFileSync(new URL('../public/data/layout.json', import.meta.url), 'utf8'));
const landmarksData = JSON.parse(fs.readFileSync(new URL('../public/data/landmarks.json', import.meta.url), 'utf8'));
const libLm = landmarksData.landmarks.find((l) => l.id === 'library');
const musLm = landmarksData.landmarks.find((l) => l.id === 'museum');
const lib = pxToWorld(...libLm.positionPx);
const mus = pxToWorld(...musLm.positionPx);
expect(lib[0] > mus[0] && lib[1] < mus[1], `图书馆相对博物馆：东(+X)、偏北(-Z)  ${lib.map(v=>v.toFixed(1))} vs ${mus.map(v=>v.toFixed(1))}`);

// 6b. 地标与楼群数据一致（图书馆/博物馆 positionPx == layout 对应建筑 centerPx）
const libB = layout.buildings.find((b) => b.id === 'b-library');
const musB = layout.buildings.find((b) => b.id === 'b-museum');
expect(libB.centerPx[0] === libLm.positionPx[0] && libB.centerPx[1] === libLm.positionPx[1], '图书馆地标与建筑坐标一致');
expect(musB.centerPx[0] === musLm.positionPx[0] && musB.centerPx[1] === musLm.positionPx[1], '博物馆地标与建筑坐标一致');

// 6c. 校园轮廓不含校外运动场（东体育场/西南操场/南操场中心都在轮廓外）
import { pointInPolygon } from '../src/utils/coord.js';
const outlineWorld = layout.campus.outlinePx.map((p) => pxToWorld(p[0], p[1]));
const offCampus = [[900, 340], [400, 515], [790, 595]];
const allOut = offCampus.every(([px, py]) => { const [x, z] = pxToWorld(px, py); return !pointInPolygon(x, z, outlineWorld); });
expect(allOut, '3 个校外运动场中心均在校园轮廓外');
const inCampus = [[566, 330], [643, 310], [500, 285], [630, 470]];
const allIn = inCampus.every(([px, py]) => { const [x, z] = pxToWorld(px, py); return pointInPolygon(x, z, outlineWorld); });
expect(allIn, '博物馆/图书馆/药王山/国际学院均在校园轮廓内');
expect((layout.tracks || []).length === 0, 'layout.tracks 为空（运动场不在校园内）');

// 6d. 建筑包围盒两两不相交（刻意连体的教学楼A/B栋连体组豁免）——旋转矩形 SAT
import { checkNoOverlap, checkCornersInside } from './layout-check.mjs';
const overlaps = checkNoOverlap();
expect(overlaps.length === 0, `建筑包围盒两两不相交${overlaps.length ? '：' + overlaps.join('；') : ''}`);

// 6e. 所有建筑四角均在校园轮廓内
const outsideCorners = checkCornersInside();
expect(outsideCorners.length === 0, `所有建筑四角位于校园轮廓内${outsideCorners.length ? '：' + outsideCorners.join('；') : ''}`);

// 7. 建筑旋转：rotation 顺时针 30° → world rotation.y = -30° → 局部 +X 朝东偏南
const rot = 30;
const turned = new THREE.Vector3(1, 0, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), (-rot * Math.PI) / 180);
expect(turned.x > 0 && turned.z > 0, `rotation=30 → 局部+X 朝东偏南 ${turned.x.toFixed(3)}, ${turned.z.toFixed(3)}`);

// 8. 北点 z < 南点 z
const b = pxToWorld(512, 260);
const s = pxToWorld(512, 460);
expect(b[1] < s[1], `北点 z=${b[1].toFixed(1)} < 南点 z=${s[1].toFixed(1)}`);

// 9. 地形/平面旋转约定：PlaneGeometry rotateX(-90°) 后 y≈0 且 (x,y)→(x,z)
const g = new THREE.PlaneGeometry(2, 1);
g.rotateX(-Math.PI / 2);
const pos = g.attributes.position;
expect(Math.abs(pos.getY(0)) < 1e-9 && Math.abs(pos.getZ(0) + 0.5) < 1e-6, 'rotateX(-90°) 后平面水平，且 (x,y)→(x,z) 无镜像');

// 10. 旧官网示意图换算仍可用（兼容备份）
const [ox, oz] = oldPxToWorld(450, 322);
expect(Math.abs(ox) < 1e-9 && Math.abs(oz) < 1e-9, '旧示意图 origin 兼容导出');

console.log(fail ? `\n${fail} failed` : '\nALL PASS');
process.exit(fail ? 1 : 0);
