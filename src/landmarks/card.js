/**
 * 地标简介卡片：名称 + 一段简介 + 来源链接。
 */
export function createCard() {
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
      }
    </style>
    <div class="card-title">
      <h2></h2>
      <button class="card-close" type="button" aria-label="关闭">×</button>
    </div>
    <p class="card-summary"></p>
    <div class="card-meta">
      <span class="card-tags"></span>
      <span class="card-confidence"></span>
      <a class="card-source" target="_blank" rel="noopener">查看官网来源</a>
    </div>
  `;
  document.body.appendChild(root);

  const titleEl = root.querySelector('h2');
  const summaryEl = root.querySelector('.card-summary');
  const tagsEl = root.querySelector('.card-tags');
  const confidenceEl = root.querySelector('.card-confidence');
  const sourceEl = root.querySelector('.card-source');
  const closeBtn = root.querySelector('.card-close');

  closeBtn.addEventListener('click', () => close());

  function open(lm) {
    titleEl.textContent = lm.name;
    summaryEl.textContent = lm.summary || '';
    tagsEl.textContent = (lm.tags || []).join(' · ');
    // 坐标置信度：estimated 提示待核对；ortho-osm/verified 标注正射图校准
    const est = lm.confidence === 'estimated';
    confidenceEl.textContent = est ? '位置为估算，待核对' : '正射图校准';
    confidenceEl.classList.toggle('is-estimated', est);
    confidenceEl.style.display = lm.confidence ? '' : 'none';
    sourceEl.href = lm.source || '#';
    root.classList.add('is-open');
    document.body.classList.add('card-open');
  }
  function close() {
    root.classList.remove('is-open');
    document.body.classList.remove('card-open');
  }

  return { open, close, root };
}
