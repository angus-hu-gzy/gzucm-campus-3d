import * as THREE from 'three';
import { pxToWorld } from '../utils/coord.js';

/**
 * 相机平滑飞行到地标。返回 Promise，飞行完成后 resolve。
 */
export function flyToLandmark(camera, orbitControls, lm, { distance = 95, polar = 0.95 } = {}) {
  const [x, z] = pxToWorld(lm.positionPx[0], lm.positionPx[1]);
  const height = lm.height ?? 20;

  const target = [x, height * 0.5, z];
  orbitControls.setView({ targetPosition: target, distance, azimuth: Math.PI * 0.22, polar }, false);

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
