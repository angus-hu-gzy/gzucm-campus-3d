/**
 * GLB 精模替换接口（spec §9 / plan M6）：
 * 地标或建筑配置了有效 `model` 路径（如 "models/library.glb"，相对 public/）时，
 * 异步加载 GLB 并按数据的位置/旋转/尺寸对齐替换概览造型；
 * 未配置或加载失败 → 静默保留程序化造型，不阻塞其他对象。
 * 替换后回调 onReplaced 以便重建碰撞包围盒并重放当前主题。
 */
import * as THREE from 'three';
import { pxToUnits } from '../utils/coord.js';

let loaderPromise = null;
/** 懒加载 GLTFLoader：仅在真的有地标配置 model 时才拉取解析器代码 */
function getLoader() {
  if (!loaderPromise) {
    loaderPromise = import('three/addons/loaders/GLTFLoader.js').then((m) => new m.GLTFLoader());
  }
  return loaderPromise;
}

const KNOWN_THEME_KEYS = new Set([
  'library', 'glass', 'glassFrame', 'steel', 'roof', 'base', 'plaza',
  'museum', 'teaching', 'stadium', 'band', 'wood', 'railing', 'rock',
  'green', 'path', 'water', 'flowerRed', 'track', 'stripe', 'default',
]);
const PREFIX_THEME_KEYS = [
  ['GLASS_', 'glass'],
  ['METAL_', 'steel'],
  ['STEEL_', 'steel'],
  ['FINS_', 'steel'],
  ['STONE_', 'base'],
  ['TRIM_', 'glassFrame'],
  ['SKIN_', 'library'],
];
const STATIC_MAT_NAMES = new Set(['interiorDark', 'interiorGlow', 'goldAccent']);
const ENV_INTENSITY = {
  glass: 1.6,
  glassFrame: 1.0,
  steel: 1.25,
  water: 1.1,
};

/** 材质名 → themeKey（去除 Blender .001 后缀，兼容已知 key、规范前缀与纯字母名） */
function resolveThemeKey(matName) {
  if (!matName || typeof matName !== 'string') return 'default';
  const cleaned = matName.replace(/\.\d+$/, '').trim();
  if (STATIC_MAT_NAMES.has(cleaned)) return null; // 室内暗腔/暖光/金匾保留原生色，不随三主题覆写
  if (KNOWN_THEME_KEYS.has(cleaned)) return cleaned;
  const upper = cleaned.toUpperCase();
  for (const [prefix, key] of PREFIX_THEME_KEYS) {
    if (upper.startsWith(prefix)) return key;
  }
  return /^[a-zA-Z]+$/.test(cleaned) ? cleaned : 'default';
}

/**
 * @param {THREE.Group} group 建筑组或地标造型组（children 为各对象 Group，name/userData.id 为 id）
 * @param {Array<{id:string, model?:string|null, sizePx:number[], height?:number, rotation?:number}>} defs
 * @param {{ onReplaced?: (id: string) => void }} [opts]
 */
export function upgradeModelsWithGLB(group, defs, { onReplaced } = {}) {
  const byId = new Map();
  for (const child of group.children) {
    const id = child.name || child.userData?.id;
    if (id) byId.set(id, child);
  }
  const seenTargets = new Set();
  const jobs = [];
  for (const def of defs) {
    if (!def.model || typeof def.model !== 'string') continue;
    const target = byId.get(def.id) || byId.get(`b-${def.id}`);
    if (!target || seenTargets.has(target)) continue;
    seenTargets.add(target);
    jobs.push(loadOne(def, target, onReplaced));
  }
  return Promise.allSettled(jobs);
}

async function loadOne(def, target, onReplaced) {
  const url = `${import.meta.env.BASE_URL}${def.model.replace(/^\/+/, '')}`;
  try {
    const loader = await getLoader();
    const gltf = await loader.loadAsync(url);
    const model = gltf.scene;

    // 尺寸对齐：modelFit==='native' 时保留模型真实米制尺寸与局部 XZ 偏移（仅贴地），避免被 sizePx 拉伸压河；
    // 否则按数据名义尺寸缩放并 XZ 居中（通用 GLB 兜底）。
    const box = new THREE.Box3().setFromObject(model);
    if (def.modelFit === 'native') {
      model.position.y -= box.min.y;
    } else {
      const size = box.getSize(new THREE.Vector3());
      const wantW = pxToUnits(def.sizePx?.[0] ?? 30);
      const wantD = pxToUnits(def.sizePx?.[1] ?? 30);
      const sx = size.x > 1e-6 ? wantW / size.x : 1;
      const sz = size.z > 1e-6 ? wantD / size.z : 1;
      const sy = def.height != null && size.y > 1e-6 ? def.height / size.y : Math.min(sx, sz);
      model.scale.set(sx, sy, sz);
      // 底面贴地、XZ 居中（GLB 原点不可控，用包围盒校正）
      const box2 = new THREE.Box3().setFromObject(model);
      const center = box2.getCenter(new THREE.Vector3());
      model.position.x -= center.x;
      model.position.z -= center.z;
      model.position.y -= box2.min.y;
    }

    // 主题兼容：按材质名映射 themeKey（兼容多材质数组、去除 .001 后缀），保留 GLB 的 roughness/metalness 反差
    model.traverse((o) => {
      if (!o.isMesh || !o.material) return;
      o.castShadow = true;
      o.receiveShadow = true;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      let meshKey = o.userData.themeKey || null;
      for (const m of mats) {
        if (!m) continue;
        const cleaned = (m.name || '').replace(/\.\d+$/, '').trim();
        if (STATIC_MAT_NAMES.has(cleaned)) {
          // 静态质感材质（室内暗腔/暖光/金色牌匾）不挂 themeKey，避免被三主题覆写
          if (cleaned === 'interiorDark') o.castShadow = false;
          if (cleaned === 'interiorGlow') o.castShadow = false;
          continue;
        }
        const k = m.userData?.themeKey || meshKey || resolveThemeKey(m.name);
        if (k) {
          m.userData = { ...(m.userData || {}), themeKey: k };
          if (ENV_INTENSITY[k] != null && 'envMapIntensity' in m) {
            m.envMapIntensity = ENV_INTENSITY[k];
          }
          if (k === 'glass') {
            m.transparent = true;
            m.opacity = Math.min(m.opacity ?? 1, 0.74);
            m.depthWrite = false;
            o.castShadow = false; // 半透玻璃不投死黑实影，透出室内退进纵深
          }
          if (!meshKey) meshKey = k;
        }
      }
      if (meshKey) o.userData.themeKey = meshKey;
    });

    // 替换：保留外层 Group 的 position/rotation/userData（位置/旋转/标识不变），只换内容
    const wrap = new THREE.Group();
    wrap.add(model);
    while (target.children.length) target.remove(target.children[0]);
    target.add(wrap);
    target.userData.model = def.model;
    const targetId = target.name || target.userData?.id || def.id;
    onReplaced?.(targetId);
  } catch (err) {
    // 静默回退：保留程序化造型；仅记录一条 warn 便于排查（不抛错、不阻塞其他地标）
    console.warn(`[GLB] ${def.id} 加载失败，保留概览造型：${url}`, err?.message || err);
  }
}