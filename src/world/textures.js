import * as THREE from 'three';

/**
 * 程序化 Canvas 纹理库（软装精修）：零外部资源，全部白/灰阶底图，
 * 由 material.color（themeKey 换色）着色，保证白模/写实/卡通三主题换色依然准确。
 * 纹理均为共享单例；水面 UV 滚动动画通过 registerWaterAnimation 注册，由渲染循环驱动。
 */

function makeCanvas(size) {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  return c;
}
function toTexture(canvas, { srgb = true } = {}) {
  const t = new THREE.CanvasTexture(canvas);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
/** 确定性伪随机（避免每次刷新纹理不同） */
function mulberry(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// —— 水面 UV 滚动动画注册表（terrain 渲染循环调用 tickWater）——
const waterAnims = [];
export function registerWaterAnimation(texture, speedX, speedY) {
  waterAnims.push({ texture, speedX, speedY });
}
export function tickWater(dt) {
  for (const a of waterAnims) {
    a.texture.offset.x = (a.texture.offset.x + a.speedX * dt) % 1;
    a.texture.offset.y = (a.texture.offset.y + a.speedY * dt) % 1;
  }
}

/** 外围大地面：极淡网格 + 草地噪点微纹理（灰度调制 ≤5%），4m/格 */
let padTex = null;
export function getPadTexture() {
  if (padTex) return padTex;
  const c = makeCanvas(256);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, 256, 256);
  const rnd = mulberry(7);
  // 草地噪点（幅度 ≤4%）
  for (let i = 0; i < 2600; i++) {
    const g = 0.965 + rnd() * 0.035;
    ctx.fillStyle = `rgba(0,0,0,${(1 - g).toFixed(3)})`;
    ctx.fillRect(rnd() * 256, rnd() * 256, 1 + rnd() * 2, 1 + rnd() * 2);
  }
  // 极淡参考网格（32px = 4m/格，幅度 2.5%）
  ctx.fillStyle = 'rgba(0,0,0,0.025)';
  for (let p = 0; p < 256; p += 32) {
    ctx.fillRect(p, 0, 1, 256);
    ctx.fillRect(0, p, 256, 1);
  }
  padTex = toTexture(c);
  padTex.repeat.set(2000 / 32, 2000 / 32); // pad 2000m，纹理 32m/瓦
  return padTex;
}

/** 校园基底：细腻混凝土/草皮混合微噪点（灰度 ≤4%），16m/瓦 */
let campusTex = null;
export function getCampusTexture() {
  if (campusTex) return campusTex;
  const c = makeCanvas(128);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, 128, 128);
  const rnd = mulberry(21);
  for (let i = 0; i < 1400; i++) {
    ctx.fillStyle = `rgba(0,0,0,${(rnd() * 0.04).toFixed(3)})`;
    ctx.fillRect(rnd() * 128, rnd() * 128, 1 + rnd() * 2, 1 + rnd());
  }
  campusTex = toTexture(c);
  // ShapeGeometry UV=世界坐标：repeat 1/16 → 16m/瓦
  campusTex.repeat.set(1 / 16, 1 / 16);
  return campusTex;
}

/** 草地微纹理（绿地/树冠下草坪）：短划痕草丝，灰度 ≤6%，8m/瓦 */
let grassTex = null;
export function getGrassTexture() {
  if (grassTex) return grassTex;
  const c = makeCanvas(128);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, 128, 128);
  const rnd = mulberry(33);
  for (let i = 0; i < 900; i++) {
    const x = rnd() * 128, y = rnd() * 128;
    ctx.strokeStyle = `rgba(0,0,0,${(0.02 + rnd() * 0.04).toFixed(3)})`;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + (rnd() - 0.5) * 3, y - 2 - rnd() * 3);
    ctx.stroke();
  }
  grassTex = toTexture(c);
  grassTex.repeat.set(1 / 8, 1 / 8);
  return grassTex;
}

/**
 * 教学楼立面真窗户阵列（1 瓦 = 4 窗 × 2 层 ≈ 12.8m × 8m）：
 * 白底 + 窗框深灰线 + 玻璃深浅灰块（对角高光）+ 外墙分缝。
 * 灰度绘制：最终颜色 = material.color(themeKey) × 灰度，三主题换色准确。
 */
/** 窗户贴图瓦尺寸（米）：4 窗×3.2m 宽、2 层×4m 高。
 *  约定：所有贴图 repeat 已按米→瓦换算，UV 一律存"米"（Shape/Extrude 默认即米；
 *  Box 面 UV 0~1 需乘真实尺寸），因此同一共享贴图可用于任意几何不拉伸。 */
export const WINDOW_TILE_W = 12.8;
export const WINDOW_TILE_H = 8;
let windowTex = null;
export function getWindowTexture() {
  if (windowTex) return windowTex;
  const S = 256;
  const c = makeCanvas(S);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, S, S);
  const cols = 4, rows = 2;
  const cw = S / cols, ch = S / rows;
  const rnd = mulberry(101);
  for (let r = 0; r < rows; r++) {
    for (let col = 0; col < cols; col++) {
      const x0 = col * cw, y0 = r * ch;
      // 窗洞（内缩：横 18%、纵 22%）
      const wx = x0 + cw * 0.18, wy = y0 + ch * 0.2;
      const ww = cw * 0.64, wh = ch * 0.56;
      // 玻璃底色：深浅灰块随机（0.62~0.8 灰度 → 换色后自然深浅窗）
      const g = 0.62 + rnd() * 0.18;
      ctx.fillStyle = `rgb(${(g * 255) | 0},${(g * 255) | 0},${(g * 255) | 0})`;
      ctx.fillRect(wx, wy, ww, wh);
      // 对角高光条（玻璃反光，亮灰）
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.beginPath();
      ctx.moveTo(wx, wy + wh);
      ctx.lineTo(wx + ww * 0.45, wy);
      ctx.lineTo(wx + ww * 0.62, wy);
      ctx.lineTo(wx + ww * 0.17, wy + wh);
      ctx.closePath();
      ctx.fill();
      // 窗框（深灰 0.45）+ 中梃
      ctx.strokeStyle = 'rgba(0,0,0,0.5)';
      ctx.lineWidth = 3;
      ctx.strokeRect(wx, wy, ww, wh);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(wx + ww / 2, wy);
      ctx.lineTo(wx + ww / 2, wy + wh);
      ctx.moveTo(wx, wy + wh * 0.55);
      ctx.lineTo(wx + ww, wy + wh * 0.55);
      ctx.stroke();
      // 窗台亮线
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.fillRect(wx - 2, wy + wh + 2, ww + 4, 3);
    }
    // 层间分缝（淡灰横线）
    ctx.fillStyle = 'rgba(0,0,0,0.08)';
    ctx.fillRect(0, r * ch, S, 2);
  }
  // 竖向墙缝
  ctx.fillStyle = 'rgba(0,0,0,0.05)';
  for (let col = 0; col <= cols; col++) ctx.fillRect(col * cw - 1, 0, 2, S);
  windowTex = toTexture(c);
  windowTex.repeat.set(1 / WINDOW_TILE_W, 1 / WINDOW_TILE_H);
  return windowTex;
}

/**
 * 幕墙贴图（图书馆/博物馆玻璃大厅）：细横竖金属窗梃网格 + 镜面高光渐变。
 * 白底灰阶：竖梃每 1.6m、横梃每 2m（1 瓦 = 8m×8m，5×4 格）。
 */
let curtainTex = null;
export function getCurtainTexture() {
  if (curtainTex) return curtainTex;
  const S = 256;
  const c = makeCanvas(S);
  const ctx = c.getContext('2d');
  // 镜面底：上亮下暗垂直渐变（0.95 → 0.85，幅度收敛避免幕墙脏暗）
  const grad = ctx.createLinearGradient(0, 0, 0, S);
  grad.addColorStop(0, '#f2f2f2');
  grad.addColorStop(0.55, '#e4e4e4');
  grad.addColorStop(1, '#d2d2d2');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, S, S);
  // 每格玻璃随机明度差 + 斜向反光带
  const rnd = mulberry(55);
  const cols = 5, rows = 4;
  const cw = S / cols, ch = S / rows;
  for (let r = 0; r < rows; r++) {
    for (let col = 0; col < cols; col++) {
      const d = (rnd() - 0.5) * 0.08;
      ctx.fillStyle = d > 0 ? `rgba(255,255,255,${d.toFixed(3)})` : `rgba(0,0,0,${(-d).toFixed(3)})`;
      ctx.fillRect(col * cw, r * ch, cw, ch);
    }
  }
  ctx.fillStyle = 'rgba(255,255,255,0.3)';
  ctx.beginPath();
  ctx.moveTo(0, S * 0.8);
  ctx.lineTo(S * 0.5, 0);
  ctx.lineTo(S * 0.72, 0);
  ctx.lineTo(S * 0.22, S);
  ctx.closePath();
  ctx.fill();
  // 金属窗梃：竖梃粗（亮金属双线）、横梃细
  for (let col = 0; col <= cols; col++) {
    const x = col * cw;
    ctx.fillStyle = 'rgba(0,0,0,0.42)';
    ctx.fillRect(x - 2, 0, 4, S);
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.fillRect(x - 1, 0, 1, S);
  }
  for (let r = 0; r <= rows; r++) {
    const y = r * ch;
    ctx.fillStyle = 'rgba(0,0,0,0.34)';
    ctx.fillRect(0, y - 1.5, S, 3);
    ctx.fillStyle = 'rgba(255,255,255,0.6)';
    ctx.fillRect(0, y - 0.5, S, 1);
  }
  curtainTex = toTexture(c);
  curtainTex.repeat.set(1 / CURTAIN_TILE, 1 / CURTAIN_TILE);
  return curtainTex;
}
export const CURTAIN_TILE = 8; // 8m/瓦

/** 道路沥青微颗粒 + 极淡车道噪纹（灰度 ≤7%），8m/瓦 */
let asphaltTex = null;
export function getAsphaltTexture() {
  if (asphaltTex) return asphaltTex;
  const c = makeCanvas(128);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, 128, 128);
  const rnd = mulberry(77);
  for (let i = 0; i < 2200; i++) {
    ctx.fillStyle = `rgba(0,0,0,${(0.015 + rnd() * 0.055).toFixed(3)})`;
    ctx.fillRect(rnd() * 128, rnd() * 128, 1, 1);
  }
  for (let i = 0; i < 260; i++) {
    ctx.fillStyle = `rgba(255,255,255,${(rnd() * 0.5).toFixed(3)})`;
    ctx.fillRect(rnd() * 128, rnd() * 128, 1, 1);
  }
  asphaltTex = toTexture(c);
  asphaltTex.repeat.set(1 / 8, 1 / 8);
  return asphaltTex;
}

/** 极轻墙面微纹理（非窗户面：屋顶/基座/山墙端头），4m/瓦，灰度 ≤4% */
let wallMicroTex = null;
export function getWallMicroTexture() {
  if (wallMicroTex) return wallMicroTex;
  const c = makeCanvas(64);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, 64, 64);
  ctx.fillStyle = 'rgba(0,0,0,0.035)';
  for (let y = 15; y < 64; y += 16) ctx.fillRect(0, y, 64, 1);
  ctx.fillStyle = 'rgba(0,0,0,0.02)';
  for (let i = 0; i < 40; i++) ctx.fillRect((i * 37) % 64, (i * 23) % 64, 1, 1);
  wallMicroTex = toTexture(c);
  wallMicroTex.repeat.set(1 / 4, 1 / 4);
  return wallMicroTex;
}

/** 广场地砖铺装：60cm 方砖 + 砖缝（灰度 ≤10%），4.8m/瓦（8 砖） */
let pavingTex = null;
export function getPavingTexture() {
  if (pavingTex) return pavingTex;
  const S = 128;
  const c = makeCanvas(S);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, S, S);
  const rnd = mulberry(91);
  const n = 8, cell = S / n;
  for (let r = 0; r < n; r++) {
    for (let col = 0; col < n; col++) {
      const d = rnd() * 0.06;
      ctx.fillStyle = `rgba(0,0,0,${d.toFixed(3)})`;
      ctx.fillRect(col * cell, r * cell, cell, cell);
    }
  }
  ctx.fillStyle = 'rgba(0,0,0,0.1)';
  for (let p = 0; p <= n; p++) {
    ctx.fillRect(p * cell - 1, 0, 1.5, S);
    ctx.fillRect(0, p * cell - 1, S, 1.5);
  }
  pavingTex = toTexture(c);
  pavingTex.repeat.set(1 / 4.8, 1 / 4.8);
  return pavingTex;
}

/**
 * 水波纹贴图：正弦叠加亮带（灰度 0.88~1.0），配合 UV 滚动产生流动感。
 * 12m/瓦；两个方向速度略不同，避免呆板平移。
 */
let waterTex = null;
export function getWaterTexture() {
  if (waterTex) return waterTex;
  const S = 128;
  const c = makeCanvas(S);
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(S, S);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const u = (x / S) * Math.PI * 2, v = (y / S) * Math.PI * 2;
      const w = Math.sin(u * 3 + v * 1.5) * 0.5 + Math.sin(u * 1.2 - v * 4) * 0.3 + Math.sin((u + v) * 2.4) * 0.2;
      const g = 0.94 + w * 0.06; // 0.88~1.0
      const i = (y * S + x) * 4;
      const b = Math.max(0, Math.min(255, g * 255)) | 0;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = b;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  waterTex = toTexture(c);
  waterTex.repeat.set(1 / 12, 1 / 12);
  registerWaterAnimation(waterTex, 0.008, 0.012); // 缓慢滚动
  return waterTex;
}

/**
 * 通用 Box 面 UV → 米：BoxGeometry UV 每面 0~1，乘该面真实尺寸后
 * 与共享贴图的 repeat（1/瓦米数）配合，任意尺寸不拉伸。
 * 面顺序：+x,-x,+y,-y,+z,-z（BoxGeometry 默认分段 1，每面 4 顶点）。
 */
export function boxUVsInMeters(geo, width, height, depth) {
  const uv = geo.attributes.uv;
  const dims = [
    [depth, height], [depth, height],
    [width, depth], [width, depth],
    [width, height], [width, height],
  ];
  for (let f = 0; f < 6; f++) {
    const [su, sv] = dims[f];
    for (let i = 0; i < 4; i++) {
      const idx = f * 4 + i;
      uv.setXY(idx, uv.getX(idx) * su, uv.getY(idx) * sv);
    }
  }
  uv.needsUpdate = true;
  return geo;
}