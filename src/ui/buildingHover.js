/**
 * 普通建筑悬停识别（轨道模式）：
 *  - 鼠标悬停到 layout 建筑上时轻微提亮该楼材质（emissive），并在鼠标旁显示名称浮标；
 *  - 移开后恢复原材质；默认不常驻任何标签，保持画面干净。
 *  - 第一人称模式下禁用（鼠标用于视角）。
 */
import * as THREE from 'three';

export function createBuildingHover({ camera, domElement, buildings, onClickBuilding }) {
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  let interactive = true;
  let hovered = null; // 当前悬停的建筑 Group
  const saved = []; // [{ material, emissive, intensity }]

  const tip = document.createElement('div');
  tip.id = 'building-tip';
  tip.style.cssText = `
    position: fixed;
    z-index: 16;
    padding: 4px 10px;
    border-radius: 999px;
    background: rgba(255,255,255,.94);
    color: #1f3a34;
    font-size: 12px;
    font-weight: 600;
    letter-spacing: .02em;
    box-shadow: 0 2px 8px rgba(0,0,0,.14);
    border: 1px solid rgba(47,111,99,.35);
    white-space: nowrap;
    pointer-events: none;
    user-select: none;
    display: none;
  `;
  document.body.appendChild(tip);

  function highlight(group) {
    group.traverse((obj) => {
      if (!obj.isMesh || !obj.material) return;
      // 材质数组（窗户阵列多面材质）逐个处理
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (!m || !m.emissive) continue;
        saved.push({ material: m, emissive: m.emissive.getHex(), intensity: m.emissiveIntensity });
        m.emissive.setHex(0x2f6f63);
        m.emissiveIntensity = 0.22;
      }
    });
  }
  function restore() {
    for (const s of saved) {
      s.material.emissive.setHex(s.emissive);
      s.material.emissiveIntensity = s.intensity;
    }
    saved.length = 0;
  }

  function clear() {
    if (hovered) restore();
    hovered = null;
    tip.style.display = 'none';
    domElement.style.cursor = '';
  }

  function pickAt(clientX, clientY) {
    pointer.x = (clientX / window.innerWidth) * 2 - 1;
    pointer.y = -(clientY / window.innerHeight) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);
    const hits = raycaster.intersectObjects(buildings.children, true);
    if (!hits.length) return null;
    let o = hits[0].object;
    while (o && o.parent !== buildings) o = o.parent;
    return o && o.userData?.kind === 'building' ? o : null;
  }

  function onPointerMove(e) {
    if (!interactive) return;
    if (e.buttons !== 0) { clear(); return; } // 拖拽旋转/平移时不做悬停
    const group = pickAt(e.clientX, e.clientY);
    if (group !== hovered) {
      if (hovered) restore();
      hovered = group;
      if (hovered) {
        highlight(hovered);
        tip.textContent = hovered.userData.label || hovered.name;
        tip.style.display = 'block';
        domElement.style.cursor = 'pointer';
      } else {
        tip.style.display = 'none';
        domElement.style.cursor = '';
      }
    }
    if (hovered) {
      const pad = 14;
      const w = tip.offsetWidth || 80;
      const x = Math.min(e.clientX + pad, window.innerWidth - w - 8);
      const y = Math.max(e.clientY - 30, 8);
      tip.style.left = `${x}px`;
      tip.style.top = `${y}px`;
    }
  }

  function onPointerLeave() {
    clear();
  }

  // 点击建筑（区别于拖拽：down/up 均在画布上、同一 pointerId 且位移 <5px 才算点击）→ 回调弹信息卡片。
  // 防穿透误触（V2-4）：点顶部按钮/操作虚拟摇杆时 down 不在画布上，抬起即使被指针捕获重定向也不触发。
  let downPos = null;
  function onPointerDownTrack(e) {
    if (!interactive || e.button !== 0) return;
    downPos = { id: e.pointerId, x: e.clientX, y: e.clientY };
  }
  function onPointerUpTrack(e) {
    if (!interactive || !downPos || e.pointerId !== downPos.id || e.button !== 0) {
      downPos = null;
      return;
    }
    const moved = Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y);
    downPos = null;
    if (moved > 5) return; // 拖拽旋转不触发
    if (e.target !== domElement) return; // 抬起落在 UI 上不触发
    const group = pickAt(e.clientX, e.clientY);
    if (group) onClickBuilding?.(group.name);
  }

  domElement.addEventListener('pointermove', onPointerMove);
  domElement.addEventListener('pointerleave', onPointerLeave);
  domElement.addEventListener('pointerdown', onPointerDownTrack);
  domElement.addEventListener('pointerup', onPointerUpTrack);
  domElement.addEventListener('pointercancel', () => { downPos = null; });

  return {
    tip,
    /** 轨道模式开启悬停；第一人称关闭并清除高亮 */
    setInteractive(v) {
      interactive = v;
      if (!v) clear();
    },
    get hoveredId() {
      return hovered?.name || null;
    },
    /** 主动拾取某屏幕点下的建筑（测试/调试用，走与悬停一致的射线） */
    pickAt,
    /** 搜索跳转等程序化聚焦：高亮某建筑并显示名称浮标（贴建筑屏幕投影位置） */
    focusBuilding(id, camera, rendererDom) {
      clear();
      const group = buildings.children.find((c) => c.name === id);
      if (!group) return false;
      hovered = group;
      highlight(group);
      tip.textContent = group.userData.label || group.name;
      tip.style.display = 'block';
      // 浮标位置：建筑包围盒中心投影到屏幕
      const box = new THREE.Box3().setFromObject(group);
      const c = box.getCenter(new THREE.Vector3()).project(camera);
      const x = Math.min(Math.max(((c.x + 1) / 2) * window.innerWidth, 8), window.innerWidth - (tip.offsetWidth || 80) - 8);
      const y = Math.max(((1 - c.y) / 2) * window.innerHeight - 30, 8);
      tip.style.left = `${x}px`;
      tip.style.top = `${y}px`;
      return true;
    },
    clear,
  };
}