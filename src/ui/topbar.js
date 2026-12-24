/**
 * 顶部栏：标题、模式切换（轨道/第一人称）、主题切换（白模/写实/卡通）。
 */
export function createTopbar({ onModeChange, onThemeChange, onOverview } = {}) {
  const root = document.createElement('div');
  root.id = 'topbar';
  root.innerHTML = `
    <style>
      #topbar {
        position: fixed;
        top: 14px;
        right: 16px;
        z-index: 18;
        display: flex;
        align-items: center;
        gap: 8px;
      }
      #topbar .tb-group {
        display: flex;
        align-items: center;
        gap: 2px;
        background: rgba(255,255,255,.92);
        border-radius: 10px;
        padding: 3px;
        box-shadow: 0 4px 14px rgba(20,34,40,.10);
      }
      #topbar .tb-btn {
        border: none;
        background: transparent;
        color: #33424c;
        font-size: 12px;
        font-weight: 500;
        padding: 6px 10px;
        border-radius: 8px;
        cursor: pointer;
        white-space: nowrap;
      }
      #topbar .tb-btn:hover {
        background: #eef2f4;
      }
      #topbar .tb-btn.is-active {
        background: #2f6f63;
        color: #fff;
      }
      #topbar .tb-label {
        font-size: 11px;
        color: #6b7a84;
        padding: 0 4px;
      }
      @media (max-width: 640px) {
        #topbar {
          top: 64px;
          right: 10px;
          left: 10px;
          justify-content: flex-end;
          gap: 6px;
        }
        #topbar .tb-btn {
          font-size: 11px;
          padding: 5px 8px;
        }
        #topbar .tb-label {
          display: none;
        }
      }
    </style>
  `;

  // 模式组
  const modeGroup = document.createElement('div');
  modeGroup.className = 'tb-group';
  modeGroup.innerHTML = `<span class="tb-label">视角</span>`;
  const modeDefs = [
    { id: 'orbit', label: '轨道' },
    { id: 'walk', label: '第一人称' },
  ];
  const modeBtns = new Map();
  for (const def of modeDefs) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'tb-btn';
    b.dataset.mode = def.id;
    b.textContent = def.label;
    b.addEventListener('click', () => onModeChange?.(def.id));
    modeGroup.appendChild(b);
    modeBtns.set(def.id, b);
  }

  // 主题组
  const themeGroup = document.createElement('div');
  themeGroup.className = 'tb-group';
  themeGroup.innerHTML = `<span class="tb-label">主题</span>`;
  const themeDefs = [
    { id: 'blueprint', label: '白模' },
    { id: 'realistic', label: '写实' },
    { id: 'cartoon', label: '卡通' },
  ];
  const themeBtns = new Map();
  for (const def of themeDefs) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'tb-btn';
    b.dataset.theme = def.id;
    b.textContent = def.label;
    b.addEventListener('click', () => onThemeChange?.(def.id));
    themeGroup.appendChild(b);
    themeBtns.set(def.id, b);
  }

  // 回到全景（一键复位到初始鸟瞰机位）
  const overviewGroup = document.createElement('div');
  overviewGroup.className = 'tb-group';
  const overviewBtn = document.createElement('button');
  overviewBtn.type = 'button';
  overviewBtn.className = 'tb-btn';
  overviewBtn.dataset.action = 'overview';
  overviewBtn.textContent = '回到全景';
  overviewBtn.addEventListener('click', () => onOverview?.());
  overviewGroup.appendChild(overviewBtn);

  root.appendChild(overviewGroup);
  root.appendChild(modeGroup);
  root.appendChild(themeGroup);
  document.body.appendChild(root);

  return {
    setMode(id) {
      for (const [key, b] of modeBtns) b.classList.toggle('is-active', key === id);
    },
    setTheme(id) {
      for (const [key, b] of themeBtns) b.classList.toggle('is-active', key === id);
    },
    root,
  };
}
