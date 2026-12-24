import { pxToWorld, MAP } from '../utils/coord.js';

/**
 * 右下角小地图：常驻、可收起。用 canvas 画缩略图，点击可飞到对应位置。
 */
export function createMinimap(layout, landmarks, { onPick } = {}) {
  const root = document.createElement('div');
  root.id = 'minimap';
  root.innerHTML = `
    <style>
      #minimap {
        position: fixed;
        right: 18px;
        bottom: 18px;
        z-index: 15;
        width: 210px;
        background: rgba(255, 255, 255, 0.94);
        border-radius: 12px;
        box-shadow: 0 8px 24px rgba(20, 34, 40, 0.18);
        overflow: hidden;
        transition: transform .2s ease;
      }
      #minimap.is-collapsed {
        width: 120px;
      }
      #minimap .mm-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: 6px 10px;
        font-size: 12px;
        color: #33424c;
        font-weight: 600;
        border-bottom: 1px solid #edf1f3;
      }
      #minimap .mm-toggle {
        border: none;
        background: #eef2f4;
        color: #4a5a63;
        border-radius: 6px;
        font-size: 11px;
        padding: 2px 8px;
        cursor: pointer;
      }
      #minimap canvas {
        display: block;
        width: 100%;
        height: auto;
        cursor: crosshair;
      }
      #minimap.is-collapsed canvas {
        display: none;
      }
      @media (max-width: 640px) {
        /* 小屏：默认收起（JS 同步），展开时也缩小，给画布留拖拽空间 */
        #minimap {
          right: 10px;
          bottom: 10px;
          width: 150px;
        }
        #minimap.is-collapsed {
          width: 96px;
        }
        /* 卡片打开时小地图让位（卡片居底全宽） */
        body.card-open #minimap {
          display: none;
        }
      }
    </style>
    <div class="mm-head">
      <span>校园地图</span>
      <button class="mm-toggle" type="button">收起</button>
    </div>
    <canvas></canvas>
  `;
  document.body.appendChild(root);

  const canvas = root.querySelector('canvas');
  const toggle = root.querySelector('.mm-toggle');
  const SIZE = 210;
  canvas.width = SIZE * 2;
  canvas.height = (SIZE * MAP.height) / MAP.width * 2;
  canvas.style.aspectRatio = `${MAP.width} / ${MAP.height}`;

  const ctx = canvas.getContext('2d');
  const W = canvas.width;
  const H = canvas.height;

  const toCanvas = ([px, py]) => [(px / MAP.width) * W, (py / MAP.height) * H];

  function draw() {
    ctx.clearRect(0, 0, W, H);
    // 背景
    ctx.fillStyle = '#eef2f4';
    ctx.fillRect(0, 0, W, H);

    // 校区轮廓
    if (layout.campus?.outlinePx) {
      ctx.beginPath();
      layout.campus.outlinePx.forEach((p, i) => {
        const [x, y] = toCanvas(p);
        i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
      });
      ctx.closePath();
      ctx.fillStyle = '#d4dcd6';
      ctx.fill();
      ctx.strokeStyle = '#2f6f4a';
      ctx.lineWidth = 3;
      ctx.stroke();
    }

    // 水系
    for (const w of layout.water || []) {
      ctx.beginPath();
      w.pointsPx.forEach((p, i) => {
        const [x, y] = toCanvas(p);
        i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
      });
      ctx.strokeStyle = '#7faec6';
      ctx.lineWidth = 10;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.stroke();
    }

    // 运动场
    for (const t of layout.tracks || []) {
      const [cx, cy] = toCanvas(t.centerPx);
      const w = (t.sizePx[0] / MAP.width) * W;
      const h = (t.sizePx[1] / MAP.height) * H;
      ctx.fillStyle = '#d9694f';
      ctx.fillRect(cx - w / 2, cy - h / 2, w, h);
      ctx.fillStyle = '#6f9b62';
      ctx.fillRect(cx - w * 0.36, cy - h * 0.34, w * 0.72, h * 0.68);
    }

    // 建筑
    for (const b of layout.buildings || []) {
      const [cx, cy] = toCanvas(b.centerPx);
      const w = (b.sizePx[0] / MAP.width) * W;
      const h = (b.sizePx[1] / MAP.height) * H;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(((b.rotation || 0) * Math.PI) / 180);
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = '#b9c4cc';
      ctx.lineWidth = 2;
      ctx.fillRect(-w / 2, -h / 2, w, h);
      ctx.strokeRect(-w / 2, -h / 2, w, h);
      ctx.restore();
    }

    // 地标点
    for (const lm of landmarks.landmarks || []) {
      const [x, y] = toCanvas(lm.positionPx);
      ctx.beginPath();
      ctx.arc(x, y, 7, 0, Math.PI * 2);
      ctx.fillStyle = '#2f6f63';
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#fff';
      ctx.stroke();
    }
  }
  draw();

  const onClick = (e) => {
    const rect = canvas.getBoundingClientRect();
    const px = ((e.clientX - rect.left) / rect.width) * MAP.width;
    const py = ((e.clientY - rect.top) / rect.height) * MAP.height;
    // 找最近的地标（若在范围内）
    let nearest = null;
    let best = Infinity;
    for (const lm of landmarks.landmarks || []) {
      const d = Math.hypot(lm.positionPx[0] - px, lm.positionPx[1] - py);
      if (d < best) {
        best = d;
        nearest = lm;
      }
    }
    const [wx, wz] = pxToWorld(px, py);
    onPick?.(nearest && best < 60 ? nearest : null, [wx, wz]);
  };
  canvas.addEventListener('click', onClick);

  const syncCollapsedClass = () => {
    document.body.classList.toggle('mm-collapsed', root.classList.contains('is-collapsed'));
  };

  // 小屏默认收起，保证 3D 画布可视/拖拽空间（随视口切换同步，只影响小屏状态）
  const mq = window.matchMedia('(max-width: 640px)');
  const syncMobileCollapse = () => {
    if (mq.matches) {
      root.classList.add('is-collapsed');
      toggle.textContent = '展开';
    }
    syncCollapsedClass();
  };
  mq.addEventListener?.('change', syncMobileCollapse);
  syncMobileCollapse();

  toggle.addEventListener('click', () => {
    root.classList.toggle('is-collapsed');
    toggle.textContent = root.classList.contains('is-collapsed') ? '展开' : '收起';
    syncCollapsedClass();
  });

  return {
    root,
    toggle() {
      root.classList.toggle('is-collapsed');
      toggle.textContent = root.classList.contains('is-collapsed') ? '展开' : '收起';
      syncCollapsedClass();
    },
  };
}
