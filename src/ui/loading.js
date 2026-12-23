/**
 * 加载进度条 UI。
 * 用法：const loading = createLoading(); loading.setProgress(0.5, '载入校园数据…'); loading.done();
 */
export function createLoading() {
  const root = document.createElement('div');
  root.id = 'loading-overlay';
  root.innerHTML = `
    <style>
      #loading-overlay {
        position: fixed;
        inset: 0;
        z-index: 100;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 14px;
        background: #e9eef2;
        color: #1f2b33;
        transition: opacity 0.35s ease;
      }
      #loading-overlay.is-hidden {
        opacity: 0;
        pointer-events: none;
      }
      #loading-overlay .loading-title {
        font-size: 15px;
        font-weight: 600;
        letter-spacing: 0.06em;
      }
      #loading-overlay .loading-bar {
        width: min(360px, 72vw);
        height: 6px;
        border-radius: 999px;
        background: #cfd8de;
        overflow: hidden;
      }
      #loading-overlay .loading-bar > i {
        display: block;
        height: 100%;
        width: 0%;
        border-radius: 999px;
        background: #3c7a6e;
        transition: width 0.2s ease;
      }
      #loading-overlay .loading-text {
        font-size: 12px;
        color: #5a6a75;
        min-height: 16px;
      }
    </style>
    <div class="loading-title">广州中医药大学 · 大学城校区</div>
    <div class="loading-bar"><i></i></div>
    <div class="loading-text">准备中…</div>
  `;
  document.body.appendChild(root);

  const bar = root.querySelector('.loading-bar > i');
  const text = root.querySelector('.loading-text');
  let current = 0;

  return {
    setProgress(value, message) {
      const clamped = Math.max(0, Math.min(1, Number(value) || 0));
      current = Math.max(current, clamped);
      bar.style.width = `${Math.round(current * 100)}%`;
      if (message) text.textContent = message;
    },
    done() {
      bar.style.width = '100%';
      text.textContent = '载入完成';
      root.classList.add('is-hidden');
      // 直接移除节点，避免过渡动画在无头/低帧率环境下滞留遮挡画面
      setTimeout(() => root.remove(), 120);
    },
  };
}
