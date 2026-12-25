/**
 * 底部居中操作提示条：按模式显示操作说明，可关闭；每次切换模式重新出现，
 * 展示 8 秒后自动淡出（悬停提示条时暂停计时）。
 */
const HINTS = {
  orbit: '左键拖拽旋转 · 滚轮缩放 · 右键平移 · 点击/悬停建筑查看',
  walk: '点击画面锁定视角 · WASD / 方向键行走 · Esc 释放鼠标',
  walkTouch: '左下摇杆行走 · 右侧拖拽转视角',
};

// 与虚拟摇杆同一显示条件：小屏（≤640px）或粗指针设备
const isTouchEnv = () => window.innerWidth <= 640 || window.matchMedia('(pointer: coarse)').matches;

export function createHintbar() {
  const root = document.createElement('div');
  root.id = 'hintbar';
  root.innerHTML = `
    <style>
      #hintbar {
        position: fixed;
        left: 50%;
        bottom: 18px;
        transform: translateX(-50%);
        z-index: 14;
        display: flex;
        align-items: center;
        gap: 10px;
        max-width: min(92vw, 640px);
        background: rgba(31,42,51,.82);
        color: #f2f6f8;
        font-size: 12px;
        line-height: 1.5;
        padding: 8px 14px;
        border-radius: 999px;
        box-shadow: 0 6px 20px rgba(20,34,40,.22);
        opacity: 0;
        pointer-events: none;
        transition: opacity .45s ease;
        user-select: none;
      }
      #hintbar.is-visible {
        opacity: 1;
        pointer-events: auto;
      }
      #hintbar .hb-text {
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      #hintbar .hb-close {
        border: none;
        background: rgba(255,255,255,.16);
        color: #f2f6f8;
        width: 20px;
        height: 20px;
        border-radius: 50%;
        cursor: pointer;
        font-size: 12px;
        line-height: 1;
        flex: none;
      }
      #hintbar .hb-close:hover {
        background: rgba(255,255,255,.3);
      }
      @media (max-width: 560px) {
        #hintbar { font-size: 11px; bottom: 12px; }
        #hintbar .hb-text { white-space: normal; }
      }
      /* 触控第一人称：提示条上移到虚拟摇杆（左下）与收起小地图（右下）上方 */
      @media (max-width: 640px) {
        body.walk-touch #hintbar { bottom: 170px; }
      }
    </style>
    <span class="hb-text"></span>
    <button class="hb-close" type="button" aria-label="关闭提示">×</button>
  `;
  document.body.appendChild(root);

  const textEl = root.querySelector('.hb-text');
  const closeBtn = root.querySelector('.hb-close');
  let timer = null;
  let dismissed = false; // 用户手动关闭后，本次模式内不再自动弹出
  let hasContent = false; // 当前模式已有提示文案（关卡后可恢复）

  function hide() {
    root.classList.remove('is-visible');
    if (timer) { clearTimeout(timer); timer = null; }
  }
  function scheduleFade() {
    if (timer) clearTimeout(timer);
    timer = setTimeout(hide, 8000);
  }

  closeBtn.addEventListener('click', () => {
    dismissed = true;
    hide();
  });
  root.addEventListener('pointerenter', () => {
    if (timer) { clearTimeout(timer); timer = null; }
  });
  root.addEventListener('pointerleave', () => {
    if (root.classList.contains('is-visible')) scheduleFade();
  });

  return {
    root,
    /** 切换模式时更新文案并重新展示（重置手动关闭状态）；小屏/触屏 walk 用摇杆文案 */
    setMode(id) {
      const key = id === 'walk' && isTouchEnv() ? 'walkTouch' : id;
      const text = HINTS[key];
      if (!text) return;
      dismissed = false;
      hasContent = true;
      textEl.textContent = text;
      root.dataset.mode = id;
      root.classList.add('is-visible');
      scheduleFade();
    },
    /** 卡片关闭后恢复提示条（V2-4）：当前模式有文案且用户未手动关闭过才恢复 */
    restore() {
      if (!hasContent || dismissed) return;
      root.classList.add('is-visible');
      scheduleFade();
    },
    get visible() {
      return root.classList.contains('is-visible');
    },
    get text() {
      return textEl.textContent;
    },
    hide,
  };
}