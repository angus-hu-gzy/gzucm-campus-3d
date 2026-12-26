import * as THREE from 'three';
import { pxToWorld, pxToUnits } from '../utils/coord.js';
import { getWindowTexture, getCurtainTexture, getWallMicroTexture, getPavingTexture, getWaterTexture, boxUVsInMeters } from './textures.js';

/** 低多边形白模风格建筑体块（保留给普通教学/用房楼群）。所有网格带 userData.themeKey 以支持三主题换色。 */
const KIND_KEYS = {
  teaching: 'teaching',
  library: 'library',
  museum: 'museum',
  stadium: 'stadium',
  scenic: 'scenic',
};

/** 材质预设：按 themeKey 拉开 PBR 反差（玻璃低粗糙高反射 / 钢构金属 / 墙体哑光微纹理） */
const MAT_PRESETS = {
  glass: { roughness: 0.12, metalness: 0.45, envMapIntensity: 1.4 },
  glassFrame: { roughness: 0.3, metalness: 0.35, envMapIntensity: 1.0 },
  steel: { roughness: 0.25, metalness: 0.65, envMapIntensity: 1.2 },
  water: { roughness: 0.15, metalness: 0.2, envMapIntensity: 1.1 },
};
/** 带窗户阵列的 Box 楼体：+x/-x/+z/-z 四面真窗户贴图（UV 按米缩放不拉伸），顶/底面微纹理。
 *  材质数组 6 项全部挂同一 themeKey，三主题换色一致。 */
function windowedBox(width, height, depth, themeKey, color, opts = {}) {
  const geo = boxUVsInMeters(new THREE.BoxGeometry(width, height, depth), width, height, depth);
  const side = wallMat(themeKey, color, { windows: true, ...opts });
  const cap = wallMat(themeKey, color, { windows: false, ...opts });
  const m = new THREE.Mesh(geo, [side, side, cap, cap, side, side]);
  m.castShadow = true;
  m.userData.themeKey = themeKey;
  return m;
}

/** 材质工厂：灰度程序化贴图 × material.color(themeKey) 着色，三主题换色准确 */
function mat(themeKey, color, opts = {}) {
  const preset = MAT_PRESETS[themeKey] || {};
  const m = new THREE.MeshStandardMaterial({
    color,
    roughness: opts.roughness ?? preset.roughness ?? 0.85,
    metalness: opts.metalness ?? preset.metalness ?? 0,
  });
  if (preset.envMapIntensity != null) m.envMapIntensity = preset.envMapIntensity;
  if (opts.map) m.map = opts.map;
  m.userData.themeKey = themeKey;
  return m;
}
/** 墙面材质：窗户阵列（侧立面）/ 微纹理（屋面端头），共享单例贴图 */
function wallMat(themeKey, color, { windows = true, ...opts } = {}) {
  return mat(themeKey, color, { ...opts, map: windows ? getWindowTexture() : getWallMicroTexture() });
}
function mesh(geo, material, { x = 0, y = 0, z = 0, themeKey, cast = true, receive = false } = {}) {
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y, z);
  if (cast) m.castShadow = true;
  if (receive) m.receiveShadow = true;
  if (themeKey) m.userData.themeKey = themeKey;
  return m;
}

/** 屋顶细节（矩形楼）：女儿墙压顶一圈 + 内缩退台/设备间，均在轮廓内、离缝防闪烁 */
function addRoofDetailsBox(g, width, depth, height) {
  const roofY = height + Math.max(1.2, height * 0.05) + 0.12; // 压条顶面
  const parapetH = 1.0, t = 0.6;
  const pw = width * 0.97, pd = depth * 0.97;
  const parapetMat = mat('roof', 0xb9b2a4, { roughness: 0.9 });
  // 女儿墙四边（在压条顶面内侧一圈，离缝 0.1）
  for (const [w, d, x, z] of [
    [pw, t, 0, pd / 2 - t / 2], [pw, t, 0, -pd / 2 + t / 2],
    [t, pd - 2 * t, pw / 2 - t / 2, 0], [t, pd - 2 * t, -pw / 2 + t / 2, 0],
  ]) {
    g.add(mesh(new THREE.BoxGeometry(w, parapetH, d), parapetMat, { x, y: roofY + parapetH / 2 + 0.1, z, themeKey: 'roof' }));
  }
  // 设备间体块（内缩，不超轮廓）
  const eqW = Math.min(width * 0.3, 12), eqD = Math.min(depth * 0.35, 10), eqH = 2.6;
  if (eqW > 3 && eqD > 3) {
    g.add(mesh(new THREE.BoxGeometry(eqW, eqH, eqD), mat('base', 0xc9c3b6, { roughness: 0.95 }), { x: -width * 0.18, y: roofY + eqH / 2 + 0.1, z: -depth * 0.12, themeKey: 'base' }));
    if (width > 40 && depth > 25) {
      g.add(mesh(new THREE.BoxGeometry(eqW * 0.6, eqH * 0.7, eqD * 0.6), mat('steel', 0xdde5e2), { x: width * 0.2, y: roofY + eqH * 0.35 + 0.1, z: depth * 0.15, themeKey: 'steel' }));
    }
  }
}

/** 入口雨棚（矩形楼南侧正面，出挑 ≤3m 不堵通道；薄板 + 两细柱） */
function addEntranceCanopy(g, width, depth, height) {
  const canopyW = Math.min(width * 0.35, 14);
  const y = Math.min(height * 0.22, 6);
  const z = depth / 2 + 1.6;
  g.add(mesh(new THREE.BoxGeometry(canopyW, 0.35, 3.2), mat('steel', 0xdde5e2), { y, z, themeKey: 'steel' }));
  for (const k of [-1, 1]) {
    g.add(mesh(new THREE.CylinderGeometry(0.18, 0.18, y - 0.2, 6), mat('steel', 0xdde5e2), { x: k * canopyW * 0.42, y: (y - 0.2) / 2, z: z + 1.2, themeKey: 'steel', cast: false }));
  }
  // 门洞深色玻璃
  g.add(mesh(new THREE.BoxGeometry(canopyW * 0.6, y * 0.8, 0.3), mat('glassFrame', 0x1f7f78, { roughness: 0.4 }), { y: y * 0.4 + 0.1, z: depth / 2 + 0.25, themeKey: 'glassFrame', cast: false }));
}

/** 概览级建筑体块：主盒（窗户阵列）+ 屋顶压条 + 基座 + 楼层窗带 */
function makeBlock({ width, depth, height, kind }) {
  const g = new THREE.Group();
  const kindKey = KIND_KEYS[kind] || 'default';
  const body = windowedBox(width, height, depth, kindKey, 0xffffff, { roughness: 0.82 });
  body.position.y = height / 2;
  body.receiveShadow = true;
  g.add(body);

  const capH = Math.max(1.2, height * 0.05);
  g.add(mesh(new THREE.BoxGeometry(width * 0.97, capH, depth * 0.97), mat('roof', 0xb9b2a4, { roughness: 0.9 }), { y: height + capH / 2 + 0.12, themeKey: 'roof' }));

  g.add(mesh(new THREE.BoxGeometry(width * 1.04, 2.5, depth * 1.04), mat('base', 0xc9c3b6, { roughness: 0.95 }), { y: 1.25, themeKey: 'base', receive: true }));

  const floors = Math.max(1, Math.floor(height / 12));
  if (floors >= 2) {
    for (let i = 1; i < floors; i++) {
      const y = (height / floors) * i;
      // 窗带双层：深色玻璃主线 + 浅色窗台细线，层次更丰富
      g.add(mesh(new THREE.BoxGeometry(width * 1.005, Math.max(1.2, height * 0.045), depth * 1.005), mat('band', 0x9aa7ae, { roughness: 0.6, metalness: 0.1 }), { y, themeKey: 'band', cast: false }));
      g.add(mesh(new THREE.BoxGeometry(width * 1.008, 0.35, depth * 1.008), mat('steel', 0xdde5e2), { y: y - Math.max(1.2, height * 0.045) / 2 - 0.28, themeKey: 'steel', cast: false }));
    }
  }
  addRoofDetailsBox(g, width, depth, height);
  if (kind === 'teaching' && width >= 30) addEntranceCanopy(g, width, depth, height);
  return g;
}

/**
 * OSM 真实轮廓体块（footprintPx）：ExtrudeGeometry 挤出主楼体 + 屋顶压条 + 基座。
 * ring 为截图像素多边形（相对 centerPx），Shape 在 XY 平面建模后 rotateX(-90°) 落到 XZ，
 * 注意 Shape y = 像素 y（向南），rotateX(-90°) 把 (x,y)→(x,z) 与 terrain.polyGeometry 同约定。
 * 相邻构件按 landmark-modeling 规范留 0.12~0.2m 微间隙防 Z-fighting。
 */
function makeFootprintBlock({ ringPx, height, kind }) {
  const g = new THREE.Group();
  const kindKey = KIND_KEYS[kind] || 'default';
  const pts = ringPx.map(([x, y]) => new THREE.Vector2(pxToUnits(x), pxToUnits(y)));
  const shape = new THREE.Shape(pts);

  const extrude = (depthY, scale = 1) => {
    const s = scale === 1 ? shape : new THREE.Shape(pts.map((p) => new THREE.Vector2(p.x * scale, p.y * scale)));
    const geo = new THREE.ExtrudeGeometry(s, { depth: depthY, bevelEnabled: false });
    geo.rotateX(-Math.PI / 2); // (x,y)→(x,z)，挤出深度 → +Y
    return geo;
  };

  // 主楼体（真实轮廓挤出；侧壁 UV 默认即米坐标，窗户贴图 repeat 按米换算不拉伸）
  const body = mesh(extrude(height), wallMat(kindKey, 0xffffff, { windows: true, roughness: 0.82 }), { themeKey: kindKey, receive: true });
  g.add(body);
  // 屋顶压条（内缩 3%，离缝 0.12m）
  const capH = Math.max(1.2, height * 0.05);
  const cap = mesh(extrude(capH, 0.97), mat('roof', 0xb9b2a4, { roughness: 0.9 }), { y: height + 0.12, themeKey: 'roof' });
  g.add(cap);
  // 基座（外扩 4%，顶面低于主楼体底 0.15m 防共面）
  const base = mesh(extrude(2.3, 1.04), mat('base', 0xc9c3b6, { roughness: 0.95 }), { themeKey: 'base', receive: true });
  base.position.y = -0.15;
  g.add(base);
  // 楼层窗带（内缩轮廓沿高度分布，用同 shape 挤出薄层外扩 0.5%）+ 窗台细线
  const floors = Math.max(1, Math.floor(height / 12));
  for (let i = 1; i < floors; i++) {
    const bandH = Math.max(1.0, height * 0.04);
    const band = mesh(extrude(bandH, 1.006), mat('band', 0x9aa7ae, { roughness: 0.6, metalness: 0.1 }), { y: (height / floors) * i, themeKey: 'band', cast: false });
    g.add(band);
    g.add(mesh(extrude(0.3, 1.009), mat('steel', 0xdde5e2), { y: (height / floors) * i - 0.42, themeKey: 'steel', cast: false }));
  }
  // 屋顶细节：女儿墙（外圈 0.97 与内圈 0.90 之间的环带挤出）+ 内缩设备间
  const roofY = height + 0.12 + capH;
  const outer = pts.map((p) => new THREE.Vector2(p.x * 0.97, p.y * 0.97));
  const inner = pts.map((p) => new THREE.Vector2(p.x * 0.9, p.y * 0.9)).reverse();
  const parapetShape = new THREE.Shape(outer);
  parapetShape.holes.push(new THREE.Path(inner));
  const parapetGeo = new THREE.ExtrudeGeometry(parapetShape, { depth: 1.0, bevelEnabled: false });
  parapetGeo.rotateX(-Math.PI / 2);
  g.add(mesh(parapetGeo, mat('roof', 0xb9b2a4, { roughness: 0.9 }), { y: roofY + 0.1, themeKey: 'roof' }));
  // 设备间（轮廓质心附近内缩体块）
  const cx = pts.reduce((s, p) => s + p.x, 0) / pts.length;
  const cz = pts.reduce((s, p) => s + p.y, 0) / pts.length;
  const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
  const spanX = Math.max(...xs) - Math.min(...xs), spanZ = Math.max(...ys) - Math.min(...ys);
  const eqW = Math.min(spanX * 0.22, 10), eqD = Math.min(spanZ * 0.22, 8);
  if (eqW > 3 && eqD > 3) {
    g.add(mesh(new THREE.BoxGeometry(eqW, 2.4, eqD), mat('base', 0xc9c3b6, { roughness: 0.95 }), { x: cx, y: roofY + 1.3, z: cz, themeKey: 'base' }));
  }
  return g;
}

/** 图书馆：横向多段楼群 + 中部青绿玻璃幕墙大厅 + 白色钢格栅屋顶 + 入口台阶/广场 */
function makeLibrary({ width, depth, height }) {
  const g = new THREE.Group();
  const glass = mat('glass', 0x2fa89a, { map: getCurtainTexture() });
  const white = wallMat('library', 0xf6f2e8, { windows: false, roughness: 0.8 });
  const roofMat = mat('roof', 0xb9b2a4, { roughness: 0.9 });
  const teal = mat('glassFrame', 0x1f7f78);
  const stepMat = mat('base', 0xc9c3b6, { roughness: 0.95 });
  const frameMat = mat('steel', 0xdde5e2);

  // 基座（不外扩过多：东侧临水）
  g.add(mesh(new THREE.BoxGeometry(width * 1.02, 2.2, depth * 1.02), stepMat, { y: 1.1, themeKey: 'base', receive: true }));

  const wingW = width * 0.27;
  const wingH = height * 0.62;
  const wingD = depth * 0.92;
  // 两侧翼楼（窗户阵列）
  for (const sx of [-1, 1]) {
    const x = sx * width * 0.33;
    const wing = windowedBox(wingW, wingH, wingD, 'library', 0xf6f2e8, { roughness: 0.8 });
    wing.position.set(x, wingH / 2 + 2.2, 0);
    wing.receiveShadow = true;
    g.add(wing);
    // 竖向青绿窗带
    const nWin = 5;
    for (let i = 0; i < nWin; i++) {
      const wx = x + ((i + 0.5) / nWin - 0.5) * wingW * 0.86;
      g.add(mesh(new THREE.BoxGeometry(wingW * 0.06, wingH * 0.8, 0.4), glass, { x: wx, y: wingH / 2 + 2.2, z: depth * 0.47, themeKey: 'glass', cast: false }));
      g.add(mesh(new THREE.BoxGeometry(wingW * 0.06, wingH * 0.8, 0.4), glass, { x: wx, y: wingH / 2 + 2.2, z: -depth * 0.47, themeKey: 'glass', cast: false }));
    }
    // 屋顶压条
    g.add(mesh(new THREE.BoxGeometry(wingW * 1.04, 1.2, wingD * 1.02), roofMat, { x, y: wingH + 2.8, themeKey: 'roof' }));
    // 顶部钢格栅架
    const frameY = wingH + 2.4 + 4;
    for (let k = 0; k < 2; k++) {
      g.add(mesh(new THREE.BoxGeometry(wingW * 0.96, 0.5, 0.5), frameMat, { x, y: frameY, z: (k - 0.5) * wingD * 0.8, themeKey: 'steel', cast: false }));
    }
    for (const k of [-1, 1]) {
      g.add(mesh(new THREE.BoxGeometry(0.5, 4, 0.5), frameMat, { x: x + k * wingW * 0.42, y: frameY - 1.5, z: 0, themeKey: 'steel', cast: false }));
    }
  }

  // 中部大厅（青绿玻璃幕墙：竖梃网格贴图 + 高反光）
  const hallW = width * 0.3;
  const hallH = height;
  const hallD = depth * 0.8;
  const hallGeo = boxUVsInMeters(new THREE.BoxGeometry(hallW, hallH, hallD), hallW, hallH, hallD);
  const hall = mesh(hallGeo, glass, { y: hallH / 2 + 2.2, themeKey: 'glass', receive: true });
  g.add(hall);
  // 大厅正面上沿的横梁/檐口
  g.add(mesh(new THREE.BoxGeometry(hallW * 1.04, 2.0, hallD * 1.04), white, { y: hallH + 1.4, themeKey: 'library' }));
  // 大厅玻璃幕墙竖框
  g.add(mesh(new THREE.BoxGeometry(hallW * 0.32, 1.4, 1.0), teal, { y: hallH * 0.58, z: hallD / 2 + 0.2, themeKey: 'glassFrame', cast: false }));
  // 大厅入口
  g.add(mesh(new THREE.BoxGeometry(hallW * 0.36, hallH * 0.42, 1.0), mat('glassFrame', 0x1f7f78, { roughness: 0.4 }), { y: hallH * 0.22 + 2.2, z: hallD / 2 + 0.3, themeKey: 'glassFrame', cast: false }));
  // 大厅顶部钢格栅屋顶（横向桁架）
  for (let i = 0; i < 5; i++) {
    const z = ((i / 4) - 0.5) * hallD * 0.95;
    g.add(mesh(new THREE.BoxGeometry(hallW * 1.12, 0.45, 0.45), frameMat, { y: hallH + 6.2, z, themeKey: 'steel', cast: false }));
  }
  for (const k of [-1, 1]) {
    g.add(mesh(new THREE.BoxGeometry(0.45, 4.4, hallD * 0.95), frameMat, { x: k * hallW * 0.5, y: hallH + 4.0, themeKey: 'steel', cast: false }));
  }
  // 入口前台阶 + 广场（收窄：东侧临秀坎涌湖面，广场不外扩出基座范围，避免压河）
  g.add(mesh(new THREE.BoxGeometry(hallW * 1.4, 1.6, 5), stepMat, { y: 0.8, z: hallD / 2 + 3.2, themeKey: 'base', receive: true }));
  const libPlazaGeo = boxUVsInMeters(new THREE.BoxGeometry(width * 0.92, 0.5, 6), width * 0.92, 0.5, 6);
  g.add(mesh(libPlazaGeo, mat('plaza', 0xdfe3e1, { roughness: 0.95, map: getPavingTexture() }), { y: 0.25, z: depth * 0.5 + 3.5, themeKey: 'plaza', receive: true }));
  return g;
}

/** 广东中医药博物馆：中高侧矮 + 正面青绿玻璃幕墙 + 白色十字构架 + 入口雨棚 + 宽台阶 */
function makeMuseum({ width, depth, height }) {
  const g = new THREE.Group();
  const whiteCap = wallMat('museum', 0xf0ebe0, { windows: false, roughness: 0.82 });
  const glass = mat('glass', 0x2fa89a, { map: getCurtainTexture() });
  const teal = mat('glassFrame', 0x1f7f78);
  const stepMat = mat('base', 0xc9c3b6, { roughness: 0.95 });
  const roofMat = mat('roof', 0xb9b2a4, { roughness: 0.9 });
  const frameMat = mat('steel', 0xdde5e2);

  g.add(mesh(new THREE.BoxGeometry(width * 1.08, 2.2, depth * 1.08), stepMat, { y: 1.1, themeKey: 'base', receive: true }));

  const towerW = width * 0.42;
  const towerD = depth * 0.92;
  // 中央塔楼（窗户阵列）
  const tower = windowedBox(towerW, height, towerD, 'museum', 0xf0ebe0, { roughness: 0.82 });
  tower.position.y = height / 2 + 2.2;
  tower.receiveShadow = true;
  g.add(tower);
  // 正面玻璃幕墙（竖梃网格贴图）
  const cwGeo = boxUVsInMeters(new THREE.BoxGeometry(towerW * 0.8, height * 0.7, 0.8), towerW * 0.8, height * 0.7, 0.8);
  g.add(mesh(cwGeo, glass, { y: height * 0.45 + 2.2, z: towerD / 2 + 0.2, themeKey: 'glass', cast: false }));
  // 塔顶挑檐
  g.add(mesh(new THREE.BoxGeometry(towerW * 1.08, 2.4, towerD * 1.05), whiteCap, { y: height + 2.6, themeKey: 'museum' }));

  // 白色“十字”构架
  const crossY = height * 0.62 + 2.2;
  g.add(mesh(new THREE.BoxGeometry(towerW * 0.9, height * 0.07, 1.0), frameMat, { y: crossY, z: towerD / 2 + 0.9, themeKey: 'steel' }));
  g.add(mesh(new THREE.BoxGeometry(towerW * 0.1, height * 0.45, 1.0), frameMat, { x: -towerW * 0.14, y: crossY - height * 0.05, z: towerD / 2 + 0.9, themeKey: 'steel' }));
  g.add(mesh(new THREE.BoxGeometry(towerW * 0.1, height * 0.45, 1.0), frameMat, { x: towerW * 0.14, y: crossY - height * 0.05, z: towerD / 2 + 0.9, themeKey: 'steel' }));
  // 十字上方四根立柱
  for (const k of [-1, 1]) {
    g.add(mesh(new THREE.BoxGeometry(towerW * 0.08, height * 0.22, 1.0), frameMat, { x: k * towerW * 0.16, y: height * 0.78 + 2.2, z: towerD / 2 + 0.9, themeKey: 'steel' }));
  }
  // 塔顶方点装饰
  for (let i = 0; i < 4; i++) {
    g.add(mesh(new THREE.BoxGeometry(2.2, 2.2, 0.8), mat('glassFrame', 0x1f7f78), { x: (i - 1.5) * towerW * 0.2, y: height * 0.9 + 2.2, z: towerD / 2 + 0.5, themeKey: 'glassFrame', cast: false }));
  }

  // 两侧低翼
  const wingW = width * 0.29;
  const wingH = height * 0.56;
  const wingD = depth * 0.86;
  for (const sx of [-1, 1]) {
    const x = sx * width * 0.35;
    const wing = windowedBox(wingW, wingH, wingD, 'museum', 0xf0ebe0, { roughness: 0.82 });
    wing.position.set(x, wingH / 2 + 2.2, 0);
    wing.receiveShadow = true;
    g.add(wing);
    g.add(mesh(new THREE.BoxGeometry(wingW * 1.03, 1.6, wingD * 1.03), roofMat, { x, y: wingH + 2.6, themeKey: 'roof' }));
    for (let i = 0; i < 3; i++) {
      for (const side of [-1, 1]) {
        const z = side * wingD * 0.3;
        g.add(mesh(new THREE.BoxGeometry(wingW * 0.8, 2.4, 0.6), glass, { x, y: wingH * (0.32 + i * 0.22) + 2.2, z, themeKey: 'glass', cast: false }));
      }
    }
  }

  // 入口雨棚 + 宽台阶
  g.add(mesh(new THREE.BoxGeometry(towerW * 0.9, 0.6, 5), frameMat, { y: height * 0.28, z: towerD / 2 + 3.4, themeKey: 'steel' }));
  g.add(mesh(new THREE.BoxGeometry(width * 1.5, 1.4, 5), stepMat, { y: 0.7, z: depth * 0.5 + 3.5, themeKey: 'base', receive: true }));
  // 入口玻璃门
  g.add(mesh(new THREE.BoxGeometry(towerW * 0.6, height * 0.3, 0.8), teal, { y: height * 0.15 + 2.2, z: towerD / 2 + 0.4, themeKey: 'glassFrame', cast: false }));
  return g;
}

/** 校训石：大块景观石 + 底座花坛 */
function makeMottoStone({ width }) {
  const g = new THREE.Group();
  const rock = mesh(new THREE.IcosahedronGeometry(width * 0.55, 0), mat('rock', 0xc9c3b6, { roughness: 1 }), { y: width * 0.55, themeKey: 'rock' });
  rock.scale.set(1, 0.85, 0.7);
  rock.rotation.set(0.1, 0.4, 0.05);
  g.add(rock);
  g.add(mesh(new THREE.CylinderGeometry(width * 0.8, width * 0.9, 1.2, 12), mat('base', 0xc9c3b6, { roughness: 0.95 }), { y: 0.6, themeKey: 'base' }));
  // 校训红花带
  g.add(mesh(new THREE.TorusGeometry(width * 0.95, 0.6, 6, 16), mat('flowerRed', 0xd9694f, { roughness: 0.8 }), { y: 1.4, themeKey: 'flowerRed', cast: false }));
  g.children[g.children.length - 1].rotation.x = Math.PI / 2;
  return g;
}

/** 一河两岸：蓝色水带 + 白色石栏杆 + 岸边步道 + 两侧绿化 */
function makeRiver({ width }) {
  const g = new THREE.Group();
  const waterGeo = boxUVsInMeters(new THREE.BoxGeometry(width, 0.8, 10), width, 0.8, 10);
  g.add(mesh(waterGeo, mat('water', 0x7faec6, { roughness: 0.3, metalness: 0.1, map: getWaterTexture() }), { y: 0.4, themeKey: 'water', cast: false, receive: true }));
  for (const sx of [-1, 1]) {
    g.add(mesh(new THREE.BoxGeometry(width * 1.02, 1.4, 1.6), mat('railing', 0xffffff, { roughness: 0.7 }), { y: 1.4, z: sx * 5.8, themeKey: 'railing' }));
  }
  return g;
}

/** 同心园：绿地 + 米色园路 + 木廊架 + 大树 */
function makeTongxin({ width }) {
  const g = new THREE.Group();
  g.add(mesh(new THREE.BoxGeometry(width * 1.4, 0.5, width * 1.1), mat('green', 0xaecba8, { roughness: 0.95 }), { y: 0.25, themeKey: 'green', receive: true }));
  // 园路
  g.add(mesh(new THREE.BoxGeometry(width * 1.4, 0.15, 2.4), mat('path', 0xf7f3ea, { roughness: 0.95 }), { y: 0.55, z: 2, themeKey: 'path', receive: true }));
  // 廊架
  const wood = mat('wood', 0x9c7b5a, { roughness: 0.9 });
  const perg = new THREE.Group();
  for (let i = 0; i < 4; i++) {
    for (const k of [-1, 1]) {
      perg.add(mesh(new THREE.CylinderGeometry(0.22, 0.22, 5, 6), wood, { x: (i - 1.5) * 3, y: 2.9, z: k * 2, themeKey: 'wood' }));
    }
    perg.add(mesh(new THREE.BoxGeometry(0.4, 0.3, 4.8), wood, { x: (i - 1.5) * 3, y: 5.5, z: 0, themeKey: 'wood' }));
  }
  perg.position.set(0, 0, -width * 0.3);
  g.add(perg);
  // 树
  g.add(mesh(new THREE.CylinderGeometry(0.4, 0.5, 4, 6), wood, { x: -width * 0.45, y: 2.4, z: -width * 0.25, themeKey: 'wood' }));
  g.add(mesh(new THREE.IcosahedronGeometry(3.6, 0), mat('green', 0x7eaa6b, { roughness: 0.85 }), { x: -width * 0.45, y: 7, z: -width * 0.25, themeKey: 'green' }));
  return g;
}

/** 根据 layout 生成所有建筑：核心地标用专用造型，其余用体块 */
export function buildBuildings(layout) {
  const group = new THREE.Group();
  group.name = 'buildings';
  for (const b of layout.buildings || []) {
    const [x, z] = pxToWorld(b.centerPx[0], b.centerPx[1]);
    const width = pxToUnits(b.sizePx[0]);
    const depth = pxToUnits(b.sizePx[1]);
    const height = b.height ?? 40;
    let block;
    if (b.kind === 'library') block = makeLibrary({ width, depth, height });
    else if (b.kind === 'museum') block = makeMuseum({ width, depth, height });
    else if (b.footprintPx && b.footprintPx.length >= 3) {
      // OSM 真实轮廓：ring 转为相对 centerPx 的偏移（buildings 组统一按 centerPx 定位）
      const ring = b.footprintPx.map(([x, y]) => [x - b.centerPx[0], y - b.centerPx[1]]);
      block = makeFootprintBlock({ ringPx: ring, height, kind: b.kind });
    } else block = makeBlock({ width, depth, height, kind: b.kind });
    block.position.set(x, 0, z);
    block.rotation.y = (-(b.rotation ?? 0) * Math.PI) / 180;
    block.name = b.id;
    block.userData = { kind: 'building', id: b.id, label: b.label };
    group.add(block);
  }
  return group;
}

/** 二层以上架空连廊：底层（y=0 ~ bottomY-0.25）完全悬空可穿行，可选两端细柱，二层至顶层挂窗户贴图与压条 */
function makeSkybridge(sb) {
  const g = new THREE.Group();
  const [x1, z1] = pxToWorld(sb.fromPx[0], sb.fromPx[1]);
  const [x2, z2] = pxToWorld(sb.toPx[0], sb.toPx[1]);
  const mx = (x1 + x2) / 2;
  const mz = (z1 + z2) / 2;
  const dx = x2 - x1;
  const dz = z2 - z1;
  const length = Math.hypot(dx, dz);
  const width = pxToUnits(sb.widthPx ?? 7);
  const bottomY = Math.max(4.5, sb.bottomY ?? 4.8);
  const topY = sb.topY ?? 30;
  const kindKey = KIND_KEYS[sb.kind] || 'teaching';

  // Three.js rotation.y=θ 把局部 +X 转到 (cosθ, 0, -sinθ)，对齐 (dx, dz) 需 θ = atan2(-dz, dx)
  g.rotation.y = Math.atan2(-dz, dx);
  g.position.set(mx, 0, mz);

  // 底部结构托板（底面 y = bottomY - 0.25 >= 4.5m）
  const deckH = 0.30;
  const deckY = bottomY - 0.10;
  const deckBottom = deckY - deckH / 2;
  g.add(mesh(new THREE.BoxGeometry(length * 0.996, deckH, width * 1.02), mat('base', 0xc9c3b6, { roughness: 0.92 }), { y: deckY, themeKey: 'base', receive: true, cast: true }));

  // 可选两端外缘细支撑柱（不占中央通行通道、不进碰撞体）
  if (sb.pillars !== false && deckBottom > 0.2) {
    const pxOff = Math.max(0, length / 2 - Math.min(3.2, length * 0.14));
    const pzOff = Math.max(0, width / 2 - 0.5);
    const pillarMat = mat('base', 0xc9c3b6, { roughness: 0.92 });
    const pillarGeo = new THREE.CylinderGeometry(0.30, 0.34, deckBottom, 8);
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        g.add(mesh(pillarGeo, pillarMat, { x: sx * pxOff, y: deckBottom / 2, z: sz * pzOff, themeKey: 'base', cast: true, receive: true }));
      }
    }
  }

  // 二层至顶层主体（四面真窗户贴图，UV 按米缩放，与托板留 0.06m 离缝防 Z-fighting）
  const bodyBottom = bottomY + 0.06;
  const bodyH = Math.max(2, topY - bodyBottom);
  const body = windowedBox(length, bodyH, width, kindKey, 0xffffff, { roughness: 0.82 });
  body.position.y = bodyBottom + bodyH / 2;
  body.receiveShadow = true;
  body.userData.isSkybridgeBody = true;
  g.add(body);

  // 楼层窗带 + 窗台细线（长度略短于主体防端头共面）
  for (const bandY of [12.5, 21.5]) {
    if (bandY >= bodyBottom + 2 && bandY <= topY - 2) {
      g.add(mesh(new THREE.BoxGeometry(length * 0.992, 1.1, width * 1.014), mat('band', 0x9aa7ae, { roughness: 0.6, metalness: 0.1 }), { y: bandY, themeKey: 'band', cast: false }));
      g.add(mesh(new THREE.BoxGeometry(length * 0.992, 0.32, width * 1.018), mat('steel', 0xdde5e2), { y: bandY - 0.82, themeKey: 'steel', cast: false }));
    }
  }

  // 屋顶压条 + 两侧女儿墙（离缝防 Z-fighting）
  const capH = 1.2;
  const roofMat = mat('roof', 0xb9b2a4, { roughness: 0.9 });
  const capY = topY + capH / 2 + 0.12;
  g.add(mesh(new THREE.BoxGeometry(length * 0.992, capH, width * 0.97), roofMat, { y: capY, themeKey: 'roof' }));
  const parapetH = 0.8;
  const parapetT = 0.55;
  const parapetZ = (width * 0.97) / 2 - parapetT / 2;
  const parapetY = topY + capH + 0.12 + parapetH / 2 + 0.1;
  for (const sz of [-1, 1]) {
    g.add(mesh(new THREE.BoxGeometry(length * 0.992, parapetH, parapetT), roofMat, { y: parapetY, z: sz * parapetZ, themeKey: 'roof' }));
  }

  g.name = sb.id;
  g.userData = { kind: 'skybridge', id: sb.id, label: sb.label, elevated: true, clearanceY: deckBottom };
  return g;
}

/** 生成所有二层以上架空连廊（单独成组，不进建筑 2D 碰撞体） */
export function buildSkybridges(layout) {
  const group = new THREE.Group();
  group.name = 'skybridges';
  for (const sb of layout.skybridges || []) {
    if (!sb.fromPx || !sb.toPx) continue;
    group.add(makeSkybridge(sb));
  }
  return group;
}

/** 核心地标的景点造型（在建筑群之外的地标标识处使用；当前只做图书馆/博物馆，其余造型保留备用） */
export function buildLandmarkModels(landmarks) {
  const group = new THREE.Group();
  group.name = 'landmark-models';
  const make = {
    'motto-stone': (lm) => makeMottoStone({ width: pxToUnits(lm.sizePx[0]) }),
    river: (lm) => makeRiver({ width: pxToUnits(lm.sizePx[0]) }),
    'tongxin-garden': (lm) => makeTongxin({ width: pxToUnits(lm.sizePx[0]) }),
  };
  for (const lm of landmarks.landmarks || []) {
    const fn = make[lm.id];
    if (!fn) continue;
    const [x, z] = pxToWorld(lm.positionPx[0], lm.positionPx[1]);
    const g = fn(lm);
    g.position.set(x, 0, z);
    g.rotation.y = (-(lm.rotation ?? 0) * Math.PI) / 180;
    g.userData = { kind: 'landmark-model', id: lm.id };
    group.add(g);
  }
  return group;
}

/** 计算建筑/地标在场景中的包围盒（供碰撞与飞行落点用） */
export function computeBounds(obj) {
  const box = new THREE.Box3().setFromObject(obj);
  if (box.isEmpty()) return null;
  return { min: box.min.toArray(), max: box.max.toArray(), center: box.getCenter(new THREE.Vector3()).toArray(), size: box.getSize(new THREE.Vector3()).toArray() };
}

/** 运动场：红色跑道环 + 绿色内场 + 白线 */
export function buildTracks(layout) {
  const group = new THREE.Group();
  group.name = 'tracks';
  for (const t of layout.tracks || []) {
    const [x, z] = pxToWorld(t.centerPx[0], t.centerPx[1]);
    const w = pxToUnits(t.sizePx[0]);
    const d = pxToUnits(t.sizePx[1]);

    const track = mesh(new THREE.BoxGeometry(w, 1.2, d), mat('track', 0xd9694f, { roughness: 0.9 }), { x, y: 0.6, z, themeKey: 'track', receive: true });
    group.add(track);

    const inner = mesh(new THREE.BoxGeometry(w * 0.72, 0.4, d * 0.68), mat('green', 0x6f9b62, { roughness: 0.95 }), { x, y: 1.3, z, themeKey: 'green', receive: true });
    group.add(inner);

    group.add(mesh(new THREE.BoxGeometry(w * 0.98, 0.1, 0.5), mat('stripe', 0xffffff, { roughness: 0.8 }), { x, y: 1.55, z, themeKey: 'stripe', cast: false }));
  }
  return group;
}
