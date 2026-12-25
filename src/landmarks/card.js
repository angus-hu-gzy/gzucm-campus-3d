/**
 * 信息卡片：兼容"核心地标"与"校园建筑"两类。
 * 地标：名称 + 简介 + tags + 坐标置信度；建筑：楼名 + 简介 + 入驻院系标签 + 核实状态 + 来源。
 * V2-4：分享按钮把 ?focus=<id>&theme=<当前主题> 直达链接写入剪贴板（含 execCommand 兜底）。
 */
export function createCard({ getShareUrl, onOpenChange } = {}) {
  const root = document.createElement('div');
  root.id = 'landmark-card';
  root.innerHTML = `
    <style>
      #landmark-card {
        position: fixed;
        right: 24px;
        bottom: 250px;
        width: min(340px, 86vw);
        background: #ffffff;
        border-radius: 14px;
        box-shadow: 0 12px 36px rgba(20, 34, 40, 0.18);
        padding: 16px 18px 14px;
        z-index: 20;
        color: #1f2b33;
        transform: translateY(8px);
        opacity: 0;
        pointer-events: none;
        transition: opacity .2s ease, transform .2s ease, bottom .25s ease;
      }
      /* 小地图收起时卡片下移补位（minimap 收起后仅剩标题条 ~34px 高） */
      body.mm-collapsed #landmark-card {
        bottom: 72px;
      }
      #landmark-card.is-open {
        opacity: 1;
        transform: translateY(0);
        pointer-events: auto;
      }
      #landmark-card .card-title {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        margin-bottom: 8px;
      }
      #landmark-card .card-title h2 {
        margin: 0;
        font-size: 16px;
        font-weight: 700;
        letter-spacing: .02em;
        flex: 1;
        min-width: 0;
      }
      #landmark-card .card-close {
        border: none;
        background: #eef2f4;
        color: #4a5a63;
        width: 24px;
        height: 24px;
        border-radius: 50%;
        cursor: pointer;
        font-size: 14px;
        line-height: 1;
      }
      #landmark-card .card-summary {
        font-size: 13px;
        line-height: 1.7;
        color: #33424c;
        margin: 0 0 10px;
      }
      #landmark-card .card-meta {
        display: flex;
        align-items: center;
        gap: 8px;
        flex-wrap: wrap;
        font-size: 11px;
        color: #6b7a84;
      }
      #landmark-card .card-tag {
        background: #e8f1ee;
        color: #2f6f63;
        border-radius: 999px;
        padding: 2px 8px;
      }
      #landmark-card .card-kind {
        flex: none;
        font-size: 10px;
        font-weight: 600;
        border-radius: 999px;
        padding: 2px 8px;
        background: #2f6f63;
        color: #fff;
      }
      #landmark-card .card-kind.is-building {
        background: #5a6a75;
      }
      #landmark-card .card-departments {
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
        margin: 0 0 10px;
      }
      #landmark-card .card-dept {
        font-size: 11px;
        background: #e8f1ee;
        color: #2f6f63;
        border-radius: 999px;
        padding: 2px 8px;
      }
      #landmark-card .card-confidence {
        border-radius: 999px;
        padding: 2px 8px;
        background: #eef2f4;
        color: #5a6a75;
      }
      #landmark-card .card-confidence.is-estimated {
        background: #fdf3e3;
        color: #9a6b1f;
      }
      #landmark-card .card-source {
        color: #2f6f63;
        text-decoration: none;
        border-bottom: 1px dotted #2f6f63;
      }
      #landmark-card .card-share {
        border: none;
        background: #e8f1ee;
        color: #2f6f63;
        font-size: 11px;
        font-weight: 600;
        border-radius: 999px;
        padding: 3px 10px;
        cursor: pointer;
        white-space: nowrap;
        transition: background .15s ease, color .15s ease;
      }
      #landmark-card .card-share:hover {
        background: #d7e9e3;
      }
      #landmark-card .card-share.is-copied {
        background: #2f6f63;
        color: #fff;
      }
      @media (max-width: 640px) {
        /* 小屏：卡片居底贴合、限高可滚，不与顶部列表/小地图打架 */
        #landmark-card {
          left: 10px;
          right: 10px;
          bottom: 10px;
          width: auto;
          max-height: 38vh;
          overflow-y: auto;
          padding: 12px 14px 10px;
        }
        body.mm-collapsed #landmark-card {
          bottom: 10px;
        }
        #landmark-card .card-summary {
          font-size: 12px;
          line-height: 1.6;
        }
        /* 触控第一人称（V2-3）：卡片改挂右上，避开左下摇杆操作区，右上角 × 可快速关闭 */
        body.walk-touch #landmark-card,
        body.walk-touch.mm-collapsed #landmark-card {
          top: 182px;
          bottom: auto;
          left: 10px;
          right: 10px;
          max-height: 30vh;
        }
        /* 卡片弹出时提示条让位隐藏，避免叠在卡片上 */
        body.walk-touch.card-open #hintbar {
          display: none;
        }
      }
    </style>
    <div class="card-title">
      <h2></h2>
      <span class="card-kind"></span>
      <button class="card-close" type="button" aria-label="关闭">×</button>
    </div>
    <p class="card-summary"></p>
    <div class="card-departments"></div>
    <div class="card-meta">
      <span class="card-tags"></span>
      <span class="card-confidence"></span>
      <a class="card-source" target="_blank" rel="noopener">查看官网来源</a>
      <button class="card-share" type="button" aria-label="复制直达链接">分享</button>
    </div>
  `;
  document.body.appendChild(root);

  const titleEl = root.querySelector('h2');
  const kindEl = root.querySelector('.card-kind');
  const summaryEl = root.querySelector('.card-summary');
  const departmentsEl = root.querySelector('.card-departments');
  const tagsEl = root.querySelector('.card-tags');
  const confidenceEl = root.querySelector('.card-confidence');
  const sourceEl = root.querySelector('.card-source');
  const closeBtn = root.querySelector('.card-close');
  const shareBtn = root.querySelector('.card-share');

  closeBtn.addEventListener('click', () => close());

  // 分享：复制当前目标直达 URL（?focus=<id>&theme=<当前主题>）
  let currentShareId = null;
  let shareTimer = null;
  /** 剪贴板兜底：clipboard API 不可用/被拒时用隐藏 textarea + execCommand */
  function legacyCopy(text) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0;';
    document.body.appendChild(ta);
    ta.select();
    ta.setSelectionRange(0, text.length);
    let ok = false;
    try {
      ok = document.execCommand('copy');
    } catch {
      ok = false;
    }
    ta.remove();
    return ok;
  }
  function flashShare(text, copied) {
    shareBtn.textContent = text;
    shareBtn.classList.toggle('is-copied', copied);
    if (shareTimer) clearTimeout(shareTimer);
    shareTimer = setTimeout(() => {
      shareBtn.textContent = '分享';
      shareBtn.classList.remove('is-copied');
      shareTimer = null;
    }, 1600);
  }
  shareBtn.addEventListener('click', async () => {
    if (!currentShareId) return;
    const url = getShareUrl ? getShareUrl(currentShareId) : `${location.origin}${location.pathname}?focus=${encodeURIComponent(currentShareId)}`;
    let ok = false;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url);
        ok = true;
      }
    } catch {
      ok = false; // 权限拒绝/非安全上下文 → 走兜底
    }
    if (!ok) ok = legacyCopy(url);
    flashShare(ok ? '已复制' : '复制失败', ok);
  });

  function open(lm) {
    currentShareId = lm.shareId || lm.id || null;
    shareBtn.style.display = currentShareId ? '' : 'none';
    shareBtn.textContent = '分享';
    shareBtn.classList.remove('is-copied');
    titleEl.textContent = lm.name;
    summaryEl.textContent = lm.summary || '';
    tagsEl.textContent = (lm.tags || []).join(' · ');
    // 类别徽章：核心地标 / 校园建筑（openBuilding 传入 isBuilding）
    const isBuilding = !!lm.isBuilding;
    kindEl.textContent = isBuilding ? '校园建筑' : '核心地标';
    kindEl.classList.toggle('is-building', isBuilding);
    // 入驻院系标签（建筑卡片）
    departmentsEl.innerHTML = '';
    for (const d of lm.departments || []) {
      const s = document.createElement('span');
      s.className = 'card-dept';
      s.textContent = d;
      departmentsEl.appendChild(s);
    }
    departmentsEl.style.display = (lm.departments || []).length ? '' : 'none';
    // 置信度：建筑用"信息为估算/官网核实"，地标用"位置为估算/正射图校准"
    const est = lm.confidence === 'estimated';
    confidenceEl.textContent = est
      ? (isBuilding ? '信息为估算，待核对' : '位置为估算，待核对')
      : (isBuilding ? '官网核实' : '正射图校准');
    confidenceEl.classList.toggle('is-estimated', est);
    confidenceEl.style.display = lm.confidence ? '' : 'none';
    sourceEl.href = lm.source || '#';
    root.classList.add('is-open');
    document.body.classList.add('card-open');
    onOpenChange?.(true);
  }
  /** 打开校园建筑卡片（layout.buildings 项：label/summary/departments/source/confidence） */
  function openBuilding(b) {
    open({
      name: b.label,
      summary: b.summary,
      departments: b.departments,
      source: b.source,
      confidence: b.confidence,
      tags: [],
      isBuilding: true,
      shareId: b.id,
    });
  }
  function close() {
    root.classList.remove('is-open');
    document.body.classList.remove('card-open');
    onOpenChange?.(false);
  }

  return { open, openBuilding, close, root, get shareId() { return currentShareId; } };
}
