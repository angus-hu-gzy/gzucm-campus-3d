import * as THREE from 'three';
import { pxToWorld, pointInPolygon, pointInOrNearPolygon } from '../utils/coord.js';

/**
 * 第一人称行走：WASD / 方向键 + 鼠标视角（指针锁定）+ 碰撞 + 校园边界。
 * 移动端（V2-3）：左下虚拟摇杆向量（setMoveVector）与键盘共用同一套速度/碰撞/边界/走近逻辑；
 * 画布触控拖拽按 pointerId 隔离（摇杆触点被摇杆组件捕获，不会到达画布），带阻尼平滑转视角。
 * 地面假定平坦（y=0），身体高度 EYE_HEIGHT。
 */
const EYE_HEIGHT = 1.8;
const WALK_SPEED = 22; // 场景单位/秒（约 1px=1.9 单位换算后的合理速度）
const RUN_MULT = 1.8;
const PLAYER_RADIUS = 1.2;
const SENSITIVITY = 0.0022;
const TOUCH_SENSITIVITY = 0.0042; // 触控拖拽灵敏度（半屏拖拽可转 ~120°）
const TOUCH_DAMPING = 0.28; // 触控视角平滑系数（每 60fps 帧）
const MAX_PITCH = 1.35;

export function createWalkControls(camera, domElement, options = {}) {
  const colliders = options.colliders || []; // [{minX,maxX,minZ,maxZ}]
  const boundary = options.boundary || null; // [[x,z],...] 校园轮廓
  const obstaclePolys = options.obstaclePolys || []; // [[[x,z],...],...] 抬升山体等不可通行多边形
  const startPos = options.startPosition || [0, EYE_HEIGHT, 0];

  let enabled = false;
  let yaw = options.startYaw ?? 0; // 看向方向：绕 Y 轴
  let pitch = options.startPitch ?? 0;
  const position = new THREE.Vector3(startPos[0], EYE_HEIGHT, startPos[2]);

  const keys = new Set();
  let locked = false;
  // 摇杆输入（touchControls 组件喂入）：moveX 右移为正、moveZ 前进为正，已归一化
  const moveVec = { x: 0, z: 0 };
  // 触控视角：单一 lookPointerId + 目标角（update 中阻尼逼近，拖拽平滑）
  let lookPointerId = null;
  let lookLastX = 0;
  let lookLastY = 0;
  let yawTarget = yaw;
  let pitchTarget = pitch;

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
      yawTarget = yaw;
      pitchTarget = pitch;
    } else if (dragLooking) {
      // 指针锁定不可用（嵌入式/受限环境）时的兜底：按住左键拖拽旋转视角
      yaw -= e.movementX * SENSITIVITY * 1.6;
      pitch = THREE.MathUtils.clamp(pitch - e.movementY * SENSITIVITY * 1.6, -MAX_PITCH, MAX_PITCH);
      yawTarget = yaw;
      pitchTarget = pitch;
    }
  }
  let dragLooking = false;
  let dragPointerId = null;
  function onPointerDown(e) {
    if (!enabled || locked || e.button !== 0) return;
    if (e.pointerType === 'touch' || e.pointerType === 'pen') {
      // 触控视角触点：按 pointerId 隔离（摇杆触点已被摇杆组件捕获，不会到达画布）
      if (lookPointerId !== null) return; // 只认第一个画布触点，多余手指忽略
      lookPointerId = e.pointerId;
      lookLastX = e.clientX;
      lookLastY = e.clientY;
      try {
        domElement.setPointerCapture(e.pointerId);
      } catch {
        /* 捕获失败仍可拖拽（window 级监听兜底） */
      }
    } else {
      dragLooking = true;
      dragPointerId = e.pointerId;
    }
  }
  function onLookPointerMove(e) {
    if (!enabled || e.pointerId !== lookPointerId) return;
    const dx = e.clientX - lookLastX;
    const dy = e.clientY - lookLastY;
    lookLastX = e.clientX;
    lookLastY = e.clientY;
    yawTarget -= dx * TOUCH_SENSITIVITY;
    pitchTarget = THREE.MathUtils.clamp(pitchTarget - dy * TOUCH_SENSITIVITY, -MAX_PITCH, MAX_PITCH);
  }
  function onPointerUp(e) {
    if (e.pointerId === lookPointerId) lookPointerId = null;
    if (dragLooking && (e.pointerId === dragPointerId || e.type === 'pointercancel')) {
      dragLooking = false;
      dragPointerId = null;
    }
  }
  function onPointerLockChange() {
    locked = document.pointerLockElement === domElement;
    if (locked) {
      dragLooking = false;
      lookPointerId = null;
    }
  }
  function onPointerLockError() {
    // 锁定被拒绝：静默降级为拖拽视角，不向控制台抛未捕获错误
    locked = false;
  }
  // 移动端不请求指针锁定（无鼠标可锁，触屏走「摇杆 + 拖拽」手势）
  const isTouchEnv = () => window.innerWidth <= 640 || window.matchMedia('(pointer: coarse)').matches;
  function requestLock() {
    if (!enabled || locked || isTouchEnv()) return;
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
  window.addEventListener('pointermove', onLookPointerMove);
  window.addEventListener('pointerup', onPointerUp);
  window.addEventListener('pointercancel', onPointerUp);
  domElement.addEventListener('click', requestLock);

  /** 判断位置是否合法：在边界内 && 不撞建筑 && 不入抬升山体 */
  function isValid(x, z) {
    if (boundary && boundary.length >= 3) {
      if (!pointInPolygon(x, z, boundary)) return false;
    }
    for (const c of colliders) {
      if (c.minY != null && c.minY >= 4.5) continue; // 架空结构（如二层以上连廊）不挡地面穿行
      if (x > c.minX - PLAYER_RADIUS && x < c.maxX + PLAYER_RADIUS && z > c.minZ - PLAYER_RADIUS && z < c.maxZ + PLAYER_RADIUS) {
        return false;
      }
    }
    for (const poly of obstaclePolys) {
      if (poly.length >= 3 && pointInOrNearPolygon(x, z, poly, PLAYER_RADIUS)) {
        return false;
      }
    }
    return true;
  }

  let enabledBefore = false;

  function update(dt) {
    if (!enabled) return;

    // 触控视角平滑：目标角 → 当前角（阻尼逼近，帧率无关）
    if (Math.abs(yawTarget - yaw) > 1e-5 || Math.abs(pitchTarget - pitch) > 1e-5) {
      const k = 1 - Math.pow(1 - TOUCH_DAMPING, dt * 60);
      yaw += (yawTarget - yaw) * k;
      pitch += (pitchTarget - pitch) * k;
    }

    const speed = WALK_SPEED * (keys.has('ShiftLeft') || keys.has('ShiftRight') ? RUN_MULT : 1);
    let forward = 0;
    let strafe = 0;
    if (keys.has('KeyW') || keys.has('ArrowUp')) forward += 1;
    if (keys.has('KeyS') || keys.has('ArrowDown')) forward -= 1;
    if (keys.has('KeyD') || keys.has('ArrowRight')) strafe += 1;
    if (keys.has('KeyA') || keys.has('ArrowLeft')) strafe -= 1;
    // 虚拟摇杆向量并入同一套输入（速度/碰撞/边界/走近逻辑完全共用）
    forward += moveVec.z;
    strafe += moveVec.x;

    if (forward !== 0 || strafe !== 0) {
      const len = Math.max(1, Math.hypot(forward, strafe)); // 摇杆半推 = 半速，合成不超 1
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
      if (!enabled) {
        if (locked) document.exitPointerLock?.();
        // 退出第一人称：清空摇杆向量与触控/拖拽触点状态
        moveVec.x = 0;
        moveVec.z = 0;
        lookPointerId = null;
        dragLooking = false;
        dragPointerId = null;
        yawTarget = yaw;
        pitchTarget = pitch;
      }
    },
    /** 虚拟摇杆输入：归一化向量（moveX 右移正 / moveZ 前进正），与 WASD 共用移动管线 */
    setMoveVector(x, z) {
      moveVec.x = THREE.MathUtils.clamp(x || 0, -1, 1);
      moveVec.z = THREE.MathUtils.clamp(z || 0, -1, 1);
    },
    getMoveVector() {
      return { moveX: moveVec.x, moveZ: moveVec.z };
    },
    /** 从相机当前状态接管（模式切换） */
    syncFromCamera(cam) {
      position.copy(cam.position);
      position.y = EYE_HEIGHT;
      const dir = new THREE.Vector3();
      cam.getWorldDirection(dir);
      yaw = Math.atan2(-dir.x, -dir.z);
      pitch = Math.asin(THREE.MathUtils.clamp(dir.y, -1, 1));
      yawTarget = yaw;
      pitchTarget = pitch;
    },
    setPosition(x, z) {
      position.set(x, EYE_HEIGHT, z);
      camera.position.copy(position);
    },
    /** 设定朝向（弧度）：yaw 绕 Y，pitch 抬头为正 */
    setOrientation(yawRad, pitchRad = 0) {
      yaw = yawRad;
      pitch = pitchRad;
      yawTarget = yaw;
      pitchTarget = pitch;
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
