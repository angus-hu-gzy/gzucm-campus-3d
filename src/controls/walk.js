import * as THREE from 'three';
import { pxToWorld, pointInPolygon } from '../utils/coord.js';

/**
 * 第一人称行走：WASD / 方向键 + 鼠标视角（指针锁定）+ 碰撞 + 校园边界。
 * 地面假定平坦（y=0），身体高度 EYE_HEIGHT。
 */
const EYE_HEIGHT = 1.8;
const WALK_SPEED = 22; // 场景单位/秒（约 1px=1.9 单位换算后的合理速度）
const RUN_MULT = 1.8;
const PLAYER_RADIUS = 1.2;
const SENSITIVITY = 0.0022;
const MAX_PITCH = 1.35;

export function createWalkControls(camera, domElement, options = {}) {
  const colliders = options.colliders || []; // [{minX,maxX,minZ,maxZ}]
  const boundary = options.boundary || null; // [[x,z],...] 校园轮廓
  const startPos = options.startPosition || [0, EYE_HEIGHT, 0];

  let enabled = false;
  let yaw = options.startYaw ?? 0; // 看向方向：绕 Y 轴
  let pitch = options.startPitch ?? 0;
  const position = new THREE.Vector3(startPos[0], EYE_HEIGHT, startPos[2]);

  const keys = new Set();
  let locked = false;

  function onKeyDown(e) {
    if (!enabled) return;
    // 输入框/按钮/可编辑区域聚焦时把键盘让给输入，避免抢键
    const t = e.target;
    const tag = t?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || t?.isContentEditable) return;
    if (tag === 'BUTTON' || tag === 'A') {
      // 让按钮/链接先用回车/空格完成原生点击，同时仍允许 WASD 走路
      if (e.code === 'Enter' || e.code === 'Space') return;
    }
    keys.add(e.code);
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
  }
  function onKeyUp(e) {
    keys.delete(e.code);
  }
  function onMouseMove(e) {
    if (!enabled) return;
    if (locked) {
      yaw -= e.movementX * SENSITIVITY;
      pitch = THREE.MathUtils.clamp(pitch - e.movementY * SENSITIVITY, -MAX_PITCH, MAX_PITCH);
    } else if (dragLooking) {
      // 指针锁定不可用（嵌入式/受限环境）时的兜底：按住左键拖拽旋转视角
      yaw -= e.movementX * SENSITIVITY * 1.6;
      pitch = THREE.MathUtils.clamp(pitch - e.movementY * SENSITIVITY * 1.6, -MAX_PITCH, MAX_PITCH);
    }
  }
  let dragLooking = false;
  function onPointerDown(e) {
    if (!enabled || locked || e.button !== 0) return;
    dragLooking = true;
  }
  function onPointerUp() {
    dragLooking = false;
  }
  function onPointerLockChange() {
    locked = document.pointerLockElement === domElement;
    if (locked) dragLooking = false;
  }
  function onPointerLockError() {
    // 锁定被拒绝：静默降级为拖拽视角，不向控制台抛未捕获错误
    locked = false;
  }
  function requestLock() {
    if (!enabled || locked) return;
    try {
      const ret = domElement.requestPointerLock?.();
      // 新版浏览器返回 Promise；嵌入式 iframe/受限环境可能 reject（WrongDocumentError 等）
      if (ret && typeof ret.catch === 'function') ret.catch(() => onPointerLockError());
    } catch {
      onPointerLockError();
    }
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  document.addEventListener('mousemove', onMouseMove);
  document.addEventListener('pointerlockchange', onPointerLockChange);
  document.addEventListener('pointerlockerror', onPointerLockError);
  domElement.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointerup', onPointerUp);
  domElement.addEventListener('click', requestLock);

  /** 判断位置是否合法：在边界内 && 不撞建筑 */
  function isValid(x, z) {
    if (boundary && boundary.length >= 3) {
      if (!pointInPolygon(x, z, boundary)) return false;
    }
    for (const c of colliders) {
      if (x > c.minX - PLAYER_RADIUS && x < c.maxX + PLAYER_RADIUS && z > c.minZ - PLAYER_RADIUS && z < c.maxZ + PLAYER_RADIUS) {
        return false;
      }
    }
    return true;
  }

  let enabledBefore = false;

  function update(dt) {
    if (!enabled) return;
    const speed = WALK_SPEED * (keys.has('ShiftLeft') || keys.has('ShiftRight') ? RUN_MULT : 1);
    let forward = 0;
    let strafe = 0;
    if (keys.has('KeyW') || keys.has('ArrowUp')) forward += 1;
    if (keys.has('KeyS') || keys.has('ArrowDown')) forward -= 1;
    if (keys.has('KeyD') || keys.has('ArrowRight')) strafe += 1;
    if (keys.has('KeyA') || keys.has('ArrowLeft')) strafe -= 1;

    if (forward !== 0 || strafe !== 0) {
      const len = Math.hypot(forward, strafe) || 1;
      forward /= len;
      strafe /= len;

      const sinY = Math.sin(yaw);
      const cosY = Math.cos(yaw);
      // 相机看向 -Z（Three 约定），yaw 绕 Y 轴旋转
      const dirX = -sinY * forward + cosY * strafe;
      const dirZ = -cosY * forward - sinY * strafe;

      const stepX = dirX * speed * dt;
      const stepZ = dirZ * speed * dt;

      // 分轴移动，允许贴墙滑动（出生点可能落在边界外/建筑里，先允许一步走出来）
      if (isValid(position.x + stepX, position.z) || !isValid(position.x, position.z)) position.x += stepX;
      if (isValid(position.x, position.z + stepZ) || !isValid(position.x, position.z)) position.z += stepZ;
    }

    position.y = EYE_HEIGHT;

    // 应用相机
    camera.position.copy(position);
    const dir = new THREE.Vector3(
      -Math.sin(yaw) * Math.cos(pitch),
      Math.sin(pitch),
      -Math.cos(yaw) * Math.cos(pitch)
    );
    camera.lookAt(camera.position.clone().add(dir));
  }

  return {
    update,
    get enabled() {
      return enabled;
    },
    set enabled(v) {
      if (v === enabled) return;
      enabled = v;
      if (!enabled && locked) document.exitPointerLock?.();
    },
    /** 从相机当前状态接管（模式切换） */
    syncFromCamera(cam) {
      position.copy(cam.position);
      position.y = EYE_HEIGHT;
      const dir = new THREE.Vector3();
      cam.getWorldDirection(dir);
      yaw = Math.atan2(-dir.x, -dir.z);
      pitch = Math.asin(THREE.MathUtils.clamp(dir.y, -1, 1));
    },
    setPosition(x, z) {
      position.set(x, EYE_HEIGHT, z);
      camera.position.copy(position);
    },
    /** 设定朝向（弧度）：yaw 绕 Y，pitch 抬头为正 */
    setOrientation(yawRad, pitchRad = 0) {
      yaw = yawRad;
      pitch = pitchRad;
    },
    getPosition() {
      return position.clone();
    },
    /** 调试：当前按键集合 */
    getKeys() {
      return [...keys];
    },
    /** 调试：当前位置是否合法 */
    isValid(x, z) {
      return isValid(x, z);
    },
    /** 当前位置是否合法，或者是否可进入（出生点即使不合法也接受第一步） */
    canStand(x, z) {
      return isValid(x, z) || !isValid(position.x, position.z);
    },
    wasEnabled: () => enabledBefore,
    requestLock,
    get locked() {
      return locked;
    },
  };
}
