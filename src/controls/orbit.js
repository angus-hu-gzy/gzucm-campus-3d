import * as THREE from 'three';

/**
 * 轨道相机：拖拽旋转、滚轮缩放、右键平移、阻尼。
 * 基于球坐标（距离 distance / 极角 polar / 方位角 azimuth）+ 目标点 target。
 * 触屏：单指旋转，双指捏合缩放。
 */
export function createOrbitControls(camera, domElement, opts = {}) {
  const minDistance = opts.minDistance ?? 30;
  const maxDistance = opts.maxDistance ?? 900;
  const minPolar = opts.minPolar ?? 0.12; // 接近俯视
  const maxPolar = opts.maxPolar ?? 1.5; // 接近水平
  const maxTargetXZ = opts.maxTargetXZ ?? 420;
  const damping = opts.damping ?? 0.12;

  // 初始值从相机当前位置反推
  const startTarget = new THREE.Vector3(0, 0, 0);
  if (opts.target) startTarget.copy(opts.target);
  const offset = camera.position.clone().sub(startTarget);
  let distance = offset.length();
  let azimuth = Math.atan2(offset.x, offset.z);
  let polar = Math.acos(THREE.MathUtils.clamp(offset.y / distance, -1, 1));
  const target = startTarget.clone();
  const desiredTarget = startTarget.clone();
  let desiredDistance = distance;
  let desiredAzimuth = azimuth;
  let desiredPolar = polar;

  let dragging = false;
  let button = 0;
  let lastX = 0;
  let lastY = 0;
  const pointers = new Map();
  let pinchStart = 0;

  const el = domElement;
  el.style.touchAction = 'none';

  function onPointerDown(e) {
    el.setPointerCapture?.(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 1) {
      dragging = true;
      button = e.button;
      lastX = e.clientX;
      lastY = e.clientY;
    } else if (pointers.size === 2) {
      pinching = true;
      const [a, b] = [...pointers.values()];
      pinchStart = Math.hypot(a.x - b.x, a.y - b.y);
    }
  }

  let pinching = false;

  function onPointerMove(e) {
    if (pointers.has(e.pointerId)) pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinching && pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinchStart > 0) {
        const ratio = pinchStart / Math.max(d, 1);
        desiredDistance = THREE.MathUtils.clamp(desiredDistance * ratio, minDistance, maxDistance);
        pinchStart = d;
      }
      return;
    }
    if (!dragging) return;
    const dx = e.clientX - lastX;
    const dy = e.clientY - lastY;
    lastX = e.clientX;
    lastY = e.clientY;

    if (button === 2) {
      // 右键平移（沿相机右方向与地面方向）
      const panSpeed = desiredDistance * 0.0015;
      const right = new THREE.Vector3(Math.cos(azimuth), 0, -Math.sin(azimuth));
      const forward = new THREE.Vector3(Math.sin(azimuth), 0, Math.cos(azimuth));
      desiredTarget.addScaledVector(right, -dx * panSpeed);
      desiredTarget.addScaledVector(forward, dy * panSpeed);
      desiredTarget.x = THREE.MathUtils.clamp(desiredTarget.x, -maxTargetXZ, maxTargetXZ);
      desiredTarget.z = THREE.MathUtils.clamp(desiredTarget.z, -maxTargetXZ, maxTargetXZ);
    } else {
      desiredAzimuth -= dx * 0.006;
      desiredPolar = THREE.MathUtils.clamp(desiredPolar - dy * 0.005, minPolar, maxPolar);
    }
  }

  function onPointerUp(e) {
    pointers.delete(e.pointerId);
    if (pointers.size < 2) pinching = false;
    if (pointers.size === 0) dragging = false;
  }

  function onWheel(e) {
    e.preventDefault();
    const factor = Math.exp(e.deltaY * 0.0012);
    desiredDistance = THREE.MathUtils.clamp(desiredDistance * factor, minDistance, maxDistance);
  }

  function onContextMenu(e) {
    e.preventDefault();
  }

  el.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp);
  window.addEventListener('pointercancel', onPointerUp);
  el.addEventListener('wheel', onWheel, { passive: false });
  el.addEventListener('contextmenu', onContextMenu);

  let enabled = true;

  function update(dt) {
    if (!enabled) return;
    const k = 1 - Math.pow(1 - damping, dt * 60);
    distance += (desiredDistance - distance) * k;
    azimuth += (desiredAzimuth - azimuth) * k;
    polar += (desiredPolar - polar) * k;
    target.lerp(desiredTarget, k);

    camera.position.set(
      target.x + distance * Math.sin(polar) * Math.sin(azimuth),
      target.y + distance * Math.cos(polar),
      target.z + distance * Math.sin(polar) * Math.cos(azimuth)
    );
    camera.lookAt(target);
  }

  return {
    update,
    get enabled() {
      return enabled;
    },
    set enabled(v) {
      enabled = v;
    },
    /** 立即（或平滑）设置到某个视角 */
    setView({ targetPosition, distance: dist, azimuth: az, polar: po } = {}, immediate = false) {
      if (targetPosition) desiredTarget.set(targetPosition[0], targetPosition[1] ?? 0, targetPosition[2]);
      if (dist != null) desiredDistance = THREE.MathUtils.clamp(dist, minDistance, maxDistance);
      if (az != null) desiredAzimuth = az;
      if (po != null) desiredPolar = THREE.MathUtils.clamp(po, minPolar, maxPolar);
      if (immediate) {
        target.copy(desiredTarget);
        distance = desiredDistance;
        azimuth = desiredAzimuth;
        polar = desiredPolar;
        camera.position.set(
          target.x + distance * Math.sin(polar) * Math.sin(azimuth),
          target.y + distance * Math.cos(polar),
          target.z + distance * Math.sin(polar) * Math.cos(azimuth)
        );
        camera.lookAt(target);
      }
    },
    /** 当前状态（供模式切换 / 测试用） */
    getState() {
      return {
        target: target.toArray(),
        distance,
        azimuth,
        polar,
      };
    },
  };
}
