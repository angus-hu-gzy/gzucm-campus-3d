/**
 * 全校建筑/地标搜索：合并 landmarks（5 核心地标）与 layout.buildings（22 栋），
 * 按名称去重（图书馆/博物馆既是地标又是建筑，只保留地标项）。
 * 模糊匹配下拉 + ↑↓ 键盘选择 + Enter 确认 + Esc 关闭。
 * 选中地标 → onPickLandmark(lm)；选中普通建筑 → onPickBuilding(b)。
 */
export function createSearch({ landmarks, layout, onPickLandmark, onPickBuilding }) {
  // 合并去重：地标优先（b-library/b-museum 与地标同名，剔除建筑侧）
  const lmNames = new Set((landmarks.landmarks || []).map((l) => l.name));
  const items = [
    ...(landmarks.landmarks || []).map((l) => ({ kind: 'landmark', id: l.id, name: l.name, data: l })),
    ...(layout.buildings || [])
      .filter((b) => !lmNames.has(b.label) && !['b-library', 'b-museum'].includes(b.id))
      .map((b) => ({ kind: 'building', id: b.id, name: b.label, data: b })),
  ];
  // 同名建筑（如两栋"教学楼（图上未标注）"）追加序号区分
  const nameCount = new Map();
  for (const it of items) nameCount.set(it.name, (nameCount.get(it.name) || 0) + 1);
  const nameSeen = new Map();
  for (const it of items) {
    if (nameCount.get(it.name) > 1) {
      const n = (nameSeen.get(it.name) || 0) + 1;
      nameSeen.set(it.name, n);
      it.displayName = `${it.name} ${n}`;
    } else {
      it.displayName = it.name;
    }
  }

  const root = document.createElement('div');
  root.id = 'search-box';
  root.innerHTML = `
    <style>
      #search-box {
        position: fixed;
        left: 18px;
        top: 84px;
        z-index: 16;
        width: 220px;
      }
      #search-box .sb-input {
        width: 100%;
        box-sizing: border-box;
        padding: 8px 12px;
        border-radius: 10px;
        border: 1px solid rgba(47,111,99,.25);
        background: rgba(255,255,255,.94);
        color: #1f2b33;
        font-size: 13px;
        outline: none;
        box-shadow: 0 2px 10px rgba(20,34,40,.06);
      }
      #search-box .sb-input:focus {
        border-color: #2f6f63;
      }
      #search-box .sb-dropdown {
        display: none;
        margin-top: 4px;
        max-height: 260px;
        overflow-y: auto;
        border-radius: 10px;
        background: rgba(255,255,255,.97);
        border: 1px solid rgba(47,111,99,.2);
        box-shadow: 0 8px 24px rgba(20,34,40,.14);
      }
      #search-box.is-open .sb-dropdown { display: block; }
      #search-box .sb-item {
        display: flex;
        align-items: center;
        gap: 8px;
        width: 100%;
        box-sizing: border-box;
        padding: 8px 12px;
        border: none;
        background: transparent;
        color: #1f2b33;
        font-size: 13px;
        text-align: left;
        cursor: pointer;
      }
      #search-box .sb-item:hover, #search-box .sb-item.is-active {
        background: #e8f1ee;
      }
      #search-box .sb-kind {
        flex: none;
        font-size: 10px;
        color: #2f6f63;
        background: #e8f1ee;
        border-radius: 999px;
        padding: 1px 6px;
      }
      #search-box .sb-item.is-active .sb-kind { background: #fff; }
      #search-box .sb-empty {
        padding: 10px 12px;
        font-size: 12px;
        color: #6b7a84;
      }
      @media (max-width: 640px) {
        /* 小屏：搜索框在顶栏与横向地标列表之间独立一行 */
        #search-box {
          left: 10px;
          right: 10px;
          top: 100px;
          width: auto;
        }
        #search-box .sb-input { padding: 6px 10px; font-size: 12px; }
        #search-box .sb-dropdown { max-height: 180px; }
      }
    </style>
    <input class="sb-input" type="text" placeholder="搜索建筑/地标，如医工楼…" autocomplete="off" />
    <div class="sb-dropdown" role="listbox"></div>
  `;
  document.body.appendChild(root);

  const input = root.querySelector('.sb-input');
  const dropdown = root.querySelector('.sb-dropdown');
  let matches = [];
  let active = -1;

  function fuzzyMatch(q, name, id) {
    q = q.trim().toLowerCase();
    if (!q) return false;
    const n = name.toLowerCase();
    const i = id.toLowerCase();
    if (n.includes(q) || i.includes(q)) return true;
    // 子序列模糊（如"医楼"匹配"医工楼"）
    let p = 0;
    for (const ch of n) {
      if (ch === q[p]) p++;
      if (p === q.length) return true;
    }
    return false;
  }

  function render() {
    dropdown.innerHTML = '';
    if (!matches.length) {
      dropdown.innerHTML = '<div class="sb-empty">无匹配结果</div>';
      return;
    }
    matches.forEach((it, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'sb-item' + (idx === active ? ' is-active' : '');
      btn.innerHTML = `<span class="sb-kind">${it.kind === 'landmark' ? '地标' : '建筑'}</span><span>${it.displayName}</span>`;
      btn.addEventListener('click', () => pick(idx));
      dropdown.appendChild(btn);
    });
  }

  function update() {
    const q = input.value;
    matches = q.trim() ? items.filter((it) => fuzzyMatch(q, it.name, it.id)).slice(0, 12) : [];
    active = matches.length ? 0 : -1;
    root.classList.toggle('is-open', q.trim().length > 0);
    render();
  }

  function close() {
    root.classList.remove('is-open');
    active = -1;
  }

  function pick(idx) {
    const it = matches[idx];
    if (!it) return;
    input.value = it.displayName;
    close();
    input.blur();
    if (it.kind === 'landmark') onPickLandmark?.(it.data);
    else onPickBuilding?.(it.data);
  }

  input.addEventListener('input', update);
  input.addEventListener('focus', () => { if (input.value.trim()) update(); });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (matches.length) { active = (active + 1) % matches.length; render(); }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (matches.length) { active = (active - 1 + matches.length) % matches.length; render(); }
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (active >= 0) pick(active);
    } else if (e.key === 'Escape') {
      close();
      input.blur();
    }
  });
  document.addEventListener('pointerdown', (e) => {
    if (!root.contains(e.target)) close();
  });

  return {
    root,
    input,
    items,
    close,
    /** 测试/调试：当前匹配与选中索引 */
    getState() {
      return { open: root.classList.contains('is-open'), count: matches.length, active, names: matches.map((m) => m.displayName) };
    },
  };
}