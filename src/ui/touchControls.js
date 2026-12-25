/**
 * 移动端第一人称触控虚拟摇杆（V2-3）：
 *  - 仅在「第一人称」模式且小屏（≤640px）或粗指针（pointer: coarse）设备显示；桌面/轨道完全隐藏。
 *  - 左下角半透明磨砂圆形底座 + 摇杆头，Pointer Events（down/move/up/cancel + setPointerCapture
 *    + touch-action:none），输出归一化 (moveX, moveZ)：moveX 右移为正、moveZ 前进为正。
 *  - 摇杆触点由本组件 setPointerCapture 收编，不会落到画布上，与 walk.js 的视角拖拽触点天然隔离。
 *  - 切回轨道 / 回到全景 / pointercancel：hide() 立即隐藏并把向量与摇杆头复位。
 */
const BASE_SIZE = 128; // 底座直径 px
const STICK_SIZE = 56; // 摇杆头直径 px
const MAX_OFFSET = (BASE_SIZE - STICK_SIZE) / 2 + 8; // 摇杆头最大偏移（边缘略出头便于满推）
const DEAD_ZONE = 0.12; // 死区：小于该幅度视为静止

export function createTouchControls({ onVector } = {}) {
  const root = document.createElement('div');
  root.id = 'touch-joystick';
  root.innerHTML = `
    <style>
      #touch-joystick {
        position: fixed;
        left: 16px;
        bottom: 24px;
        z-index: 16;
        width: ${BASE_SIZE}px;
        height: ${BASE_SIZE}px;
        border-radius: 50%;
        background: rgba(31, 42, 51, 0.30);
        border: 1.5px solid rgba(255, 255, 255, 0.38);
        backdrop-filter: blur(8px);
        -webkit-backdrop-filter: blur(8px);
        box-shadow: 0 8px 24px rgba(20, 34, 40, 0.22);
        touch-action: none;
        user-select: none;
        -webkit-user-select: none;
        display: none;
      }
      #touch-joystick.is-visible { display: block; }
      #touch-joystick .tj-stick {
        position: absolute;
        left: 50%;
        top: 50%;
        width: ${STICK_SIZE}px;
        height: ${STICK_SIZE}px;
        margin: -${STICK_SIZE / 2}px 0 0 -${STICK_SIZE / 2}px;
        border-radius: 50%;
        background: rgba(255, 255, 255, 0.82);
        border: 1px solid rgba(47, 111, 99, 0.45);
        box-shadow: 0 4px 12px rgba(20, 34, 40, 0.28);
        pointer-events: none;
        transform: translate(0px, 0px);
      }
      #touch-joystick.is-active .tj-stick {
        background: #ffffff;
        border-color: #2f6f63;
      }
    </style>
    <div class="tj-stick"></div>
  `;
  document.body.appendChild(root);

  const stick = root.querySelector('.tj-stick');
  let activeId = null; // 当前摇杆触点 pointerId（与视角拖拽触点隔离）
  let centerX = 0;
  let centerY = 0;
  let moveX = 0;
  let moveZ = 0;

  function emit() {
    onVector?.(moveX, moveZ);
  }

  function resetStick() {
    activeId = null;
    moveX = 0;
    moveZ = 0;
    stick.style.transform = 'translate(0px, 0px)';
    root.classList.remove('is-active');
    emit();
  }

  function updateFromPointer(e) {
    let dx = e.clientX - centerX;
    let dy = e.clientY - centerY;
    const len = Math.hypot(dx, dy);
    if (len > MAX_OFFSET) {
      dx *= MAX_OFFSET / len;
      dy *= MAX_OFFSET / len;
    }
    stick.style.transform = `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px)`;
    let nx = dx / MAX_OFFSET;
    let nz = -dy / MAX_OFFSET; // 屏幕向上 = 前进
    const mag = Math.hypot(nx, nz);
    if (mag < DEAD_ZONE) {
      nx = 0;
      nz = 0;
    } else if (mag > 1) {
      nx /= mag;
      nz /= mag;
    }
    moveX = nx;
    moveZ = nz;
    emit();
  }

  root.addEventListener('pointerdown', (e) => {
    if (activeId !== null) return; // 已有摇杆触点，忽略多余手指
    e.preventDefault();
    e.stopPropagation();
    activeId = e.pointerId;
    try {
      root.setPointerCapture(e.pointerId);
    } catch {
      /* 合成事件/受限环境下捕获可能失败：仍按 client 坐标计算 */
    }
    const rect = root.getBoundingClientRect();
    centerX = rect.left + rect.width / 2;
    centerY = rect.top + rect.height / 2;
    root.classList.add('is-active');
    updateFromPointer(e);
  });

  root.addEventListener('pointermove', (e) => {
    if (e.pointerId !== activeId) return;
    e.preventDefault();
    updateFromPointer(e);
  });

  function onRelease(e) {
    if (e.pointerId !== activeId) return;
    try {
      root.releasePointerCapture?.(e.pointerId);
    } catch {
      /* 已释放 */
    }
    resetStick();
  }
  root.addEventListener('pointerup', onRelease);
  root.addEventListener('pointercancel', onRelease);
  // 捕获意外丢失（系统手势打断等）也按取消处理
  root.addEventListener('lostpointercapture', (e) => {
    if (e.pointerId === activeId) resetStick();
  });

  // 显示条件：第一人称 && (小屏 || 粗指针)；桌面与轨道模式完全隐藏
  const mqSmall = window.matchMedia('(max-width: 640px)');
  const mqCoarse = window.matchMedia('(pointer: coarse)');
  let mode = 'orbit';
  let visible = false;

  function sync() {
    const should = mode === 'walk' && (window.innerWidth <= 640 || mqSmall.matches || mqCoarse.matches);
    if (should === visible) return;
    visible = should;
    root.classList.toggle('is-visible', should);
    document.body.classList.toggle('walk-touch', should);
    if (!should) resetStick(); // 隐藏即复位向量为 (0,0)
  }
  mqSmall.addEventListener?.('change', sync);
  mqCoarse.addEventListener?.('change', sync);
  window.addEventListener('resize', sync);

  return {
    root,
    /** 模式切换入口：'orbit' | 'walk' */
    setMode(id) {
      mode = id;
      sync();
    },
    /** 立即隐藏并复位（回到全景 / pointercancel / 退出第一人称） */
    hide() {
      visible = false;
      root.classList.remove('is-visible');
      document.body.classList.remove('walk-touch');
      resetStick();
    },
    get visible() {
      return visible;
    },
    getVector() {
      return { moveX, moveZ };
    },
  };
}