/**
 * 左侧地标列表：点击后触发 onSelect(lm)。
 */
export function createList(landmarks, { onSelect } = {}) {
  const root = document.createElement('div');
  root.id = 'landmark-list';
  root.innerHTML = `
    <style>
      #landmark-list {
        position: fixed;
        left: 18px;
        top: 128px;
        z-index: 15;
        display: flex;
        flex-direction: column;
        gap: 6px;
        width: 150px;
      }
      #landmark-list .list-item {
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 9px 12px;
        border-radius: 10px;
        background: rgba(255, 255, 255, 0.9);
        border: 1px solid rgba(47, 111, 99, 0.18);
        color: #1f2b33;
        font-size: 13px;
        font-weight: 500;
        cursor: pointer;
        text-align: left;
        box-shadow: 0 2px 10px rgba(20, 34, 40, 0.06);
        transition: background .15s ease, transform .15s ease, border-color .15s ease;
      }
      #landmark-list .list-item:hover {
        background: #ffffff;
        transform: translateX(2px);
      }
      #landmark-list .list-item.is-active {
        background: #2f6f63;
        border-color: #2f6f63;
        color: #fff;
      }
      #landmark-list .list-dot {
        width: 8px;
        height: 8px;
        border-radius: 50%;
        background: #2f6f63;
        flex: none;
      }
      #landmark-list .list-item.is-active .list-dot {
        background: #fff;
      }
      @media (max-width: 640px) {
        /* 小屏：列表变顶部横向可滚动条（topbar 下方），不占画布中部 */
        #landmark-list {
          left: 10px;
          right: 10px;
          top: 138px;
          width: auto;
          flex-direction: row;
          gap: 6px;
          overflow-x: auto;
          padding-bottom: 4px;
          scrollbar-width: none;
        }
        #landmark-list::-webkit-scrollbar { display: none; }
        #landmark-list .list-item {
          flex: none;
          padding: 6px 10px;
          font-size: 12px;
          white-space: nowrap;
        }
        #landmark-list .list-item:hover {
          transform: none;
        }
      }
    </style>
  `;

  const buttons = new Map();
  for (const lm of landmarks.landmarks || []) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'list-item';
    btn.innerHTML = `<span class="list-dot"></span><span>${lm.name}</span>`;
    btn.addEventListener('click', () => onSelect?.(lm));
    root.appendChild(btn);
    buttons.set(lm.id, btn);
  }
  document.body.appendChild(root);

  return {
    setActive(id) {
      for (const [key, btn] of buttons) {
        btn.classList.toggle('is-active', key === id);
      }
    },
    root,
  };
}
