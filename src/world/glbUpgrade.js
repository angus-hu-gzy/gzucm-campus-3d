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
  const jobs = [];
  for (const def of defs) {
    if (!def.model || typeof def.model !== 'string') continue;
    const target = byId.get(def.id);
    if (!target) continue;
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

    // 尺寸对齐：把 GLB 原始包围盒缩放到数据名义尺寸（sizePx → 米；height 优先，缺省按 XZ 比例推）
    const box = new THREE.Box3().setFromObject(model);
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

    // 主题兼容：无 themeKey 的网格按材质名/兜底挂 'default'，保证三主题可换色
    model.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = true;
      o.receiveShadow = true;
      if (!o.userData.themeKey) {
        const key = o.material?.name && /^[a-zA-Z]+$/.test(o.material.name) ? o.material.name : 'default';
        o.userData.themeKey = key;
      }
    });

    // 替换：保留外层 Group 的 position/rotation/userData（位置/旋转/标识不变），只换内容
    const wrap = new THREE.Group();
    wrap.add(model);
    while (target.children.length) target.remove(target.children[0]);
    target.add(wrap);
    target.userData.model = def.model;
    onReplaced?.(def.id);
  } catch (err) {
    // 静默回退：保留程序化造型；仅记录一条 warn 便于排查（不抛错、不阻塞其他地标）
    console.warn(`[GLB] ${def.id} 加载失败，保留概览造型：${url}`, err?.message || err);
  }
}