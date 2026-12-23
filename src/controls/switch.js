import * as THREE from 'three';
import { createOrbitControls } from './orbit.js';
import { createWalkControls } from './walk.js';
import { pxToWorld, pxToUnits } from '../utils/coord.js';

/**
 * 视角模式切换：轨道相机 <-> 第一人称行走。
 * 两种模式共享同一个 camera；切换时保持位置/朝向连续。
 */
export function createModeController({ camera, domElement, layout, landmarks, bounds = {} }) {
  const orbit = createOrbitControls(camera, domElement, {
    target: new THREE.Vector3(0, 0, 0),
    maxDistance: 900,
  });

  // 碰撞体：优先用造型的真实包围盒（已含旋转后的世界 AABB），否则退回 layout 尺寸
  const colliders = (layout.buildings || []).map((b) => {
    const bd = bounds[b.id];
    if (bd) {
      return { minX: bd.min[0], maxX: bd.max[0], minZ: bd.min[2], maxZ: bd.max[2] };
    }
    const [cx, cz] = pxToWorld(b.centerPx[0], b.centerPx[1]);
    const halfW = pxToUnits(b.sizePx[0]) * 0.5;
    const halfD = pxToUnits(b.sizePx[1]) * 0.5;
    // 旋转 0~45° 时保守放大，避免对角穿模
    const rot = ((b.rotation ?? 0) * Math.PI) / 180;
    const k = Math.abs(Math.cos(rot)) + Math.abs(Math.sin(rot)) * (halfD / halfW);
    return { minX: cx - halfW * k, maxX: cx + halfW * k, minZ: cz - halfD * k, maxZ: cz + halfD * k };
  });

  const boundary = (layout.campus?.outlinePx || []).map(([px, py]) => pxToWorld(px, py));

  // 出生点：在校园轮廓内找一个不在建筑里的空地（扫描线找内部格点）
  let start = [0, 1.8, 0];
  if (boundary.length >= 3) {
    const inBoundary = (x, z) => {
      let inside = false;
      for (let i = 0, j = boundary.length - 1; i < boundary.length; j = i++) {
        const [xi, zi] = boundary[i];
        const [xj, zj] = boundary[j];
        if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
      }
      return inside;
    };
    const blocked = (x, z) => colliders.some((c) => x > c.minX - 4 && x < c.maxX + 4 && z > c.minZ - 4 && z < c.maxZ + 4);
    const xs = boundary.map((p) => p[0]);
    const zs = boundary.map((p) => p[1]);
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const minZ = Math.min(...zs);
    const maxZ = Math.max(...zs);
    let found = false;
    for (let z = minZ + 10; z <= maxZ - 10 && !found; z += 12) {
      for (let x = minX + 10; x <= maxX - 10; x += 12) {
        if (inBoundary(x, z) && !blocked(x, z)) {
          start = [x, 1.8, z];
          found = true;
          break;
        }
      }
    }
  }

  const walk = createWalkControls(camera, domElement, {
    colliders,
    boundary,
    startPosition: start,
  });

  let mode = 'orbit'; // 'orbit' | 'walk'

  function setMode(next) {
    if (next === mode) return;
    if (next === 'walk') {
      walk.syncFromCamera(camera);
      walk.enabled = true;
      orbit.enabled = false;
      mode = 'walk';
      walk.requestLock();
    } else {
      walk.enabled = false;
      orbit.enabled = true;
      // 用当前相机位置反推轨道参数（保持连续）
      const dist = 120;
      const dir = new THREE.Vector3();
      camera.getWorldDirection(dir);
      const target = camera.position.clone().add(dir.multiplyScalar(dist));
      const offset = camera.position.clone().sub(target);
      orbit.setView(
        {
          targetPosition: [target.x, 0, target.z],
          distance: offset.length(),
          azimuth: Math.atan2(offset.x, offset.z),
          polar: Math.acos(THREE.MathUtils.clamp(offset.y / offset.length(), -1, 1)),
        },
        true
      );
      mode = 'orbit';
    }
  }

  return {
    orbit,
    walk,
    get mode() {
      return mode;
    },
    setMode,
    toggle() {
      setMode(mode === 'orbit' ? 'walk' : 'orbit');
    },
    update(dt) {
      if (mode === 'orbit') orbit.update(dt);
      else walk.update(dt);
    },
    setOrbitView(view) {
      orbit.setView(view);
    },
  };
}
