import * as THREE from 'three';
import { createOrbitControls } from './orbit.js';
import { createWalkControls } from './walk.js';
import { pxToWorld, pxToUnits, pointInPolygon, pointInOrNearPolygon } from '../utils/coord.js';

/**
 * 视角模式切换：轨道相机 <-> 第一人称行走。
 * 两种模式共享同一个 camera；切换时保持位置/朝向连续。
 */
export function createModeController({ camera, domElement, layout, landmarks, bounds = {} }) {
  const orbit = createOrbitControls(camera, domElement, {
    target: new THREE.Vector3(0, 0, 0),
    maxDistance: 900,
  });

  // 碰撞体：优先用造型的真实包围盒（已含旋转后的世界 AABB），否则退回 layout 尺寸。
  // 架空连廊（layout.skybridges 或底部离地 ≥4.5m 的悬空体块）不进入地面 2D AABB 碰撞阻挡，确保第一人称可自由穿行。
  const ELEVATED_CLEARANCE = 4.5;
  const buildColliders = (bMap) =>
    (layout.buildings || [])
      .filter((b) => {
        if (b.elevated === true) return false;
        if ((b.bottomY ?? 0) >= ELEVATED_CLEARANCE) return false;
        if ((bMap[b.id]?.min?.[1] ?? 0) >= ELEVATED_CLEARANCE) return false;
        return true;
      })
      .map((b) => {
        const bd = bMap[b.id];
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
  const colliders = buildColliders(bounds);
  const refreshColliders = (nextBounds) => {
    const updated = buildColliders(nextBounds || {});
    colliders.splice(0, colliders.length, ...updated);
  };

  const boundary = (layout.campus?.outlinePx || []).map(([px, py]) => pxToWorld(px, py));

  // 药王山抬升台地（与 terrain.js 第 1 层一致：scale=0.72，顶高 3.2m > 人眼高 1.8m；第 2 层完全在其内部）
  const YAOWANG_TERRACE_SCALE = 0.72;
  const obstaclePolys = (layout.greenZones || [])
    .filter((g) => g.id === 'green-yaowang' && g.pointsPx?.length >= 3)
    .map((g) => {
      const pts = g.pointsPx.map(([px, py]) => pxToWorld(px, py));
      const cx = pts.reduce((s, p) => s + p[0], 0) / pts.length;
      const cz = pts.reduce((s, p) => s + p[1], 0) / pts.length;
      return pts.map(([x, z]) => [cx + (x - cx) * YAOWANG_TERRACE_SCALE, cz + (z - cz) * YAOWANG_TERRACE_SCALE]);
    });
  const hitsObstacle = (x, z, pad = 0) => obstaclePolys.some((poly) => pointInOrNearPolygon(x, z, poly, pad));

  // 出生点：在校园轮廓内找一个不在建筑与抬升山体里的空地（扫描线找内部格点）
  let start = [0, 1.8, 0];
  if (boundary.length >= 3) {
    const blocked = (x, z) =>
      colliders.some((c) => x > c.minX - 4 && x < c.maxX + 4 && z > c.minZ - 4 && z < c.maxZ + 4) ||
      hitsObstacle(x, z, 4);
    const xs = boundary.map((p) => p[0]);
    const zs = boundary.map((p) => p[1]);
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const minZ = Math.min(...zs);
    const maxZ = Math.max(...zs);
    let found = false;
    for (let z = minZ + 10; z <= maxZ - 10 && !found; z += 12) {
      for (let x = minX + 10; x <= maxX - 10; x += 12) {
        if (pointInPolygon(x, z, boundary) && !blocked(x, z)) {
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
    obstaclePolys,
    startPosition: start,
  });

  let mode = 'orbit'; // 'orbit' | 'walk'

  /** 找一个开阔站立点：优先候选点附近合法位置，否则退回出生点 */
  const inBoundary = (x, z) => pointInPolygon(x, z, boundary);
  const isBlocked = (x, z) =>
    colliders.some((c) => x > c.minX - 3 && x < c.maxX + 3 && z > c.minZ - 3 && z < c.maxZ + 3) ||
    hitsObstacle(x, z, 3);
  const canStand = (x, z) => (boundary.length >= 3 ? inBoundary(x, z) && !isBlocked(x, z) : !isBlocked(x, z));
  /** 开阔：距任何建筑包围盒 ≥ margin，且距抬升山体 ≥ min(margin, 8) */
  const isOpen = (x, z, margin) =>
    (boundary.length < 3 || inBoundary(x, z)) &&
    !colliders.some((c) => x > c.minX - margin && x < c.maxX + margin && z > c.minZ - margin && z < c.maxZ + margin) &&
    !hitsObstacle(x, z, Math.min(margin, 8));
  function findOpenSpotNear(px, pz, lookTx, lookTz) {
    // 视野开阔度：朝注视方向采样都不在建筑盒或抬升山体内（避免出生即面壁/面山）
    const viewClear = (x, z) => {
      const dx = lookTx - x;
      const dz = lookTz - z;
      const len = Math.hypot(dx, dz);
      if (len < 2) return true;
      for (const d of [12, 24, 40, 60]) {
        if (d >= len - 6) break; // 已接近目标建筑，前方即目标本身，允许
        const fx = x + (dx / len) * d;
        const fz = z + (dz / len) * d;
        if (
          colliders.some((c) => fx > c.minX - 2 && fx < c.maxX + 2 && fz > c.minZ - 2 && fz < c.maxZ + 2) ||
          hitsObstacle(fx, fz, 2)
        ) {
          return false;
        }
      }
      return true;
    };
    // 先找开阔点（离墙 ≥18m 且视野净空），逐级放宽，最后退回合法点/出生点
    for (const margin of [18, 12, 6]) {
      if (isOpen(px, pz, margin) && viewClear(px, pz)) return [px, pz];
      for (let r = 8; r <= 160; r += 8) {
        for (let a = 0; a < 16; a++) {
          const x = px + r * Math.cos((a / 16) * Math.PI * 2);
          const z = pz + r * Math.sin((a / 16) * Math.PI * 2);
          if (isOpen(x, z, margin) && viewClear(x, z)) return [x, z];
        }
      }
    }
    if (canStand(px, pz)) return [px, pz];
    return [start[0], start[2]];
  }

  function setMode(next) {
    if (next === mode) return;
    if (next === 'walk') {
      // 切入第一人称：落在开阔路面/广场，水平视野朝向轨道注视点（通常是当前地标或校园中心），
      // 避免继承轨道相机的高空位置/俯仰角导致贴墙或纯色画面。
      const t = orbit.getState().target;
      // 注视点向校园中心方向回拉，避免出生点贴着目标建筑墙面
      const spawnAimX = t[0] * 0.65;
      const spawnAimZ = t[2] * 0.65;
      const [sx, sz] = findOpenSpotNear(spawnAimX, spawnAimZ, t[0], t[2]);
      walk.setPosition(sx, sz);
      const lookX = t[0] - sx;
      const lookZ = t[2] - sz;
      const yaw = Math.hypot(lookX, lookZ) > 2 ? Math.atan2(-lookX, -lookZ) : 0;
      walk.setOrientation(yaw, 0); // 水平视野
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
    setOrbitView(view, immediate = false) {
      orbit.setView(view, immediate);
    },
    obstaclePolys,
    refreshColliders,
  };
}
