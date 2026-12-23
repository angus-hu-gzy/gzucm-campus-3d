import * as THREE from 'three';
import { createOrbitControls } from './orbit.js';
import { createWalkControls } from './walk.js';
import { pxToWorld, pxToUnits } from '../utils/coord.js';

/**
 * 视角模式切换：轨道相机 <-> 第一人称行走。
 * 两种模式共享同一个 camera；切换时保持位置/朝向连续。
 */
export function createModeController({ camera, domElement, layout, landmarks }) {
  const orbit = createOrbitControls(camera, domElement, {
    target: new THREE.Vector3(0, 0, 0),
    maxDistance: 900,
  });

  // 碰撞体：所有建筑（AABB 近似）
  const colliders = (layout.buildings || []).map((b) => {
    const [cx, cz] = pxToWorld(b.centerPx[0], b.centerPx[1]);
    const halfW = pxToUnits(b.sizePx[0]) * 0.5;
    const halfD = pxToUnits(b.sizePx[1]) * 0.5;
    return { minX: cx - halfW, maxX: cx + halfW, minZ: cz - halfD, maxZ: cz + halfD };
  });

  const boundary = (layout.campus?.outlinePx || []).map(([px, py]) => pxToWorld(px, py));

  // 出生点：取轮廓多边形内部的中心（在建筑间空地），保证一定在校园内
  let start = [0, 1.8, 0];
  if (boundary.length >= 3) {
    // 多边形几何中心可能落在建筑或界外，这里取轮廓顶点平均后再按 0.62 内收一次
    let cx = 0;
    let cz = 0;
    for (const [x, z] of boundary) {
      cx += x;
      cz += z;
    }
    cx /= boundary.length;
    cz /= boundary.length;
    const blocked = colliders.some((c) => cx > c.minX && cx < c.maxX && cz > c.minZ && cz < c.maxZ);
    start = blocked ? [cx * 0.62, 1.8, cz * 0.62] : [cx, 1.8, cz];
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
