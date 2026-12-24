import * as THREE from 'three';
import { pxToWorld } from '../utils/coord.js';

/**
 * 相机平滑飞行到地标。返回 Promise，飞行完成后 resolve。
 */
export function flyToLandmark(camera, orbitControls, lm, { distance = null, polar = 0.95, bounds = null, buildingSize = null } = {}) {
  const [x, z] = pxToWorld(lm.positionPx[0], lm.positionPx[1]);

  // 落点：用造型包围盒中心（有的话），否则按地标高度
  let target;
  let finalDistance;
  if (bounds && bounds.min) {
    const cx = (bounds.min[0] + bounds.max[0]) / 2;
    const cy = (bounds.min[1] + bounds.max[1]) / 2;
    const cz = (bounds.min[2] + bounds.max[2]) / 2;
    const sx = bounds.max[0] - bounds.min[0];
    const sy = bounds.max[1] - bounds.min[1];
    const sz = bounds.max[2] - bounds.min[2];
    const span = Math.max(sx, sy, sz);
    target = [cx, cy, cz];
    finalDistance = distance ?? Math.max(span * 1.35, lm.height ? lm.height * 1.2 : 18, 14);
  } else {
    const height = lm.height ?? 20;
    const sizeX = (lm.sizePx?.[0] ?? 30) * 1.099;
    const sizeZ = (lm.sizePx?.[1] ?? 30) * 1.099;
    const span = Math.max(sizeX, sizeZ, height);
    target = [x, height * 0.5, z];
    finalDistance = distance ?? Math.max(span * 1.35, 14);
  }

  // 取景方位：优先地标自带 cameraView（避免默认方位被邻近楼体遮挡），否则用默认东南侧
  const view = lm.cameraView || {};
  const azimuth = view.azimuth ?? Math.PI * 0.22;
  const finalPolar = view.polar ?? polar;
  if (view.distance != null) finalDistance = view.distance;
  orbitControls.setView({ targetPosition: target, distance: finalDistance, azimuth, polar: finalPolar }, false);

  return new Promise((resolve) => {
    const started = performance.now();
    const duration = 700;
    const tick = (now) => {
      if (now - started >= duration) {
        resolve();
        return;
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
}
