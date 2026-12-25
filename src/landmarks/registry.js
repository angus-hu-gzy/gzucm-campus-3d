import * as THREE from 'three';
import { CSS2DRenderer, CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { pxToWorld } from '../utils/coord.js';

/**
 * 地标注册与交互：
 *  - 把 landmarks.json 映射成场景对象（可点击体块/标记）
 *  - 悬浮标签（CSS2D）
 *  - 点击 / 悬停 raycast
 *  - 第一人称走近自动触发
 */
export function createLandmarkRegistry({ scene, camera, landmarks, domElement, onSelect, onApproach, bounds = {} }) {
  const labelRenderer = new CSS2DRenderer();
  labelRenderer.setSize(window.innerWidth, window.innerHeight);
  labelRenderer.domElement.style.position = 'fixed';
  labelRenderer.domElement.style.top = '0';
  labelRenderer.domElement.style.left = '0';
  labelRenderer.domElement.style.pointerEvents = 'none';
  labelRenderer.domElement.style.zIndex = '5';
  document.body.appendChild(labelRenderer.domElement);

  const group = new THREE.Group();
  group.name = 'landmarks';
  scene.add(group);

  const items = []; // { data, position: Vector3, object, label, el, approached }
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  let hovered = null;
  let interactive = true; // 轨道模式可悬停/点击；第一人称关闭

  for (const lm of landmarks.landmarks || []) {
    const [x, z] = pxToWorld(lm.positionPx[0], lm.positionPx[1]);
    const position = new THREE.Vector3(x, 0, z);

    // 可点击的标记体（上部悬浮的八面体，朝向相机）
    const markerMat = new THREE.MeshStandardMaterial({
      color: 0x2f6f63,
      emissive: 0x1e4d44,
      emissiveIntensity: 0.45,
      roughness: 0.5,
      transparent: true,
      opacity: 0.95,
    });
    const marker = new THREE.Mesh(new THREE.OctahedronGeometry(5, 0), markerMat);
    marker.position.set(x, 22, z);
    marker.userData = { landmarkId: lm.id, themeKey: 'landmark' };
    marker.name = `landmark-${lm.id}`;
    group.add(marker);

    // 立杆
    const stemMat = new THREE.MeshStandardMaterial({ color: 0x2f6f63, roughness: 0.7 });
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.6, 16, 6), stemMat);
    stem.position.set(x, 10, z);
    stem.userData = { landmarkId: lm.id, themeKey: 'landmark' };
    group.add(stem);

    // 地面光圈
    const ringMat = new THREE.MeshBasicMaterial({ color: 0x2f6f63, transparent: true, opacity: 0.35, side: THREE.DoubleSide });
    const ring = new THREE.Mesh(new THREE.RingGeometry(7, 9, 24), ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(x, 0.3, z);
    ring.userData.themeKey = 'landmark';
    group.add(ring);

    // 悬浮标签
    const el = document.createElement('div');
    el.className = 'landmark-label';
    el.textContent = lm.name;
    el.style.cssText = `
      padding: 4px 10px;
      border-radius: 999px;
      background: rgba(255,255,255,.92);
      color: #1f3a34;
      font-size: 12px;
      font-weight: 600;
      letter-spacing: .02em;
      box-shadow: 0 2px 8px rgba(0,0,0,.12);
      border: 1px solid rgba(47,111,99,.35);
      white-space: nowrap;
      transition: transform .15s ease, background .15s ease;
    `;
    const label = new CSS2DObject(el);
    label.position.set(x, 32, z);
    group.add(label);

    items.push({
      data: lm,
      position,
      object: marker,
      label,
      el,
      marker,
      stem,
      ring,
      approached: false,
    });
  }

  function setHovered(item) {    if (hovered === item) return;
    if (hovered) {
      hovered.el.style.background = 'rgba(255,255,255,.92)';
      hovered.marker.material.emissiveIntensity = 0.45;
    }
    hovered = item;
    if (hovered) {
      hovered.el.style.background = '#2f6f63';
      hovered.el.style.color = '#fff';
      hovered.marker.material.emissiveIntensity = 0.9;
      hovered.el.style.transform = 'scale(1.06)';
    } else {
      items.forEach((it) => {
        it.el.style.color = '#1f3a34';
        it.el.style.transform = '';
      });
    }
  }

  function onPointerMove(e) {
    // 只有轨道模式才做悬停检测（第一人称下鼠标用于转视角/锁定，不做 raycast）
    if (!interactive) return;
    pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
    pointer.y = -(e.clientY / window.innerHeight) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);
    const hits = raycaster.intersectObjects(items.flatMap((it) => [it.marker, it.stem]), false);
    const hitId = hits[0]?.object?.userData?.landmarkId;
    setHovered(items.find((it) => it.data.id === hitId) || null);
  }

  // 防穿透误触（V2-4）：只有 down/up 均落在画布上、同一 pointerId 且位移 <5px 才判定场景点击，
  // 避免点顶部按钮 / 操作或释放虚拟摇杆（指针捕获重定向）时穿透触发背景地标弹卡。
  let sceneDown = null; // { id, x, y }
  function onScenePointerDown(e) {
    if (!interactive || e.button !== 0) return;
    sceneDown = { id: e.pointerId, x: e.clientX, y: e.clientY };
  }
  function onScenePointerUp(e) {
    if (!interactive || !sceneDown || e.pointerId !== sceneDown.id || e.button !== 0) {
      sceneDown = null;
      return;
    }
    const moved = Math.hypot(e.clientX - sceneDown.x, e.clientY - sceneDown.y);
    sceneDown = null;
    if (moved > 5) return; // 拖拽旋转不触发
    if (e.target !== domElement) return; // 抬起落在 UI 上不触发
    pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
    pointer.y = -(e.clientY / window.innerHeight) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);
    const hits = raycaster.intersectObjects(items.flatMap((it) => [it.marker, it.stem]), false);
    const hitId = hits[0]?.object?.userData?.landmarkId;
    if (hitId) {
      const item = items.find((it) => it.data.id === hitId);
      onSelect?.(item.data);
    }
  }

  domElement.addEventListener('pointermove', onPointerMove);
  domElement.addEventListener('pointerdown', onScenePointerDown);
  domElement.addEventListener('pointerup', onScenePointerUp);
  domElement.addEventListener('pointercancel', () => { sceneDown = null; });

  // 标签订阅窗口变化，保持与渲染器同步
  window.addEventListener('resize', () => {
    labelRenderer.setSize(window.innerWidth, window.innerHeight);
  });

  /** 玩家是否处于某地标的走近触发圈内（建筑按到造型 AABB 距离 <12m；景点按中心距 <22m） */
  function isInsideTrigger(it, playerPos) {
    const bd = bounds[it.data.id] || bounds[`b-${it.data.id}`];
    if (bd && bd.min && bd.max) {
      const dx = Math.max(bd.min[0] - playerPos.x, 0, playerPos.x - bd.max[0]);
      const dz = Math.max(bd.min[2] - playerPos.z, 0, playerPos.z - bd.max[2]);
      return Math.hypot(dx, dz) < 12; // 距造型外墙 12m 内
    }
    return Math.hypot(playerPos.x - it.position.x, playerPos.z - it.position.z) < 22;
  }

  return {
    items,
    labelRenderer,
    renderLabels: () => labelRenderer.render(scene, camera),
    resize() {
      labelRenderer.setSize(window.innerWidth, window.innerHeight);
    },
    /** 第一人称走近检测：进入触发范围时返回地标（每次进入只触发一次）。
     *  建筑类地标用"到造型包围盒的距离"（碰撞盒含台阶/广场，中心距外墙可远超 22m，
     *  按中心距离判定会永远无法触发）；景点类仍按到中心距离 22m。 */
    checkApproach(playerPos) {
      for (const it of items) {
        const inside = isInsideTrigger(it, playerPos);
        if (inside && !it.approached) {
          it.approached = true;
          onApproach?.(it.data);
        } else if (!inside) {
          it.approached = false;
        }
      }
    },
    /** 切入第一人称首帧同步（V2-4 修复）：出生点可能恰好落在某地标触发圈内，
     *  静默标记 approached，不触发 onApproach 弹卡；玩家走出后再走入（或走近
     *  其他地标）才正常弹卡。 */
    syncApproach(playerPos) {
      for (const it of items) {
        it.approached = isInsideTrigger(it, playerPos);
      }
    },
    getItem(id) {
      return items.find((it) => it.data.id === id);
    },
    /** 轨道模式开启悬停/点击 raycast；第一人称关闭（鼠标用于视角） */
    setInteractive(v) {
      interactive = v;
      if (!v) setHovered(null);
    },
    /** 高亮某个地标（列表选中时） */
    highlight(id) {
      for (const it of items) {
        const on = it.data.id === id;
        it.ring.material.opacity = on ? 0.8 : 0.35;
        it.marker.material.emissiveIntensity = on ? 1.1 : 0.45;
        it.el.style.background = on ? '#2f6f63' : 'rgba(255,255,255,.92)';
        it.el.style.color = on ? '#fff' : '#1f3a34';
      }
    },
  };
}
