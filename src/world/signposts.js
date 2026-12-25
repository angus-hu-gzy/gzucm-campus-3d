import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { pxToWorld, pointInPolygon } from '../utils/coord.js';

/**
 * 外围方位路牌（V2-4）：校园边界外侧真实方位的低干扰半透明悬浮指示，
 * 帮助轨道模式远/中景认路（西南生活区 / 东侧体育场 / 西北校门 / 东南广药路）。
 * 纯 CSS2D 悬浮标签：不新增 Mesh、不进碰撞体、不改 layout.tracks=[] 与校园轮廓；
 * 仅轨道模式且相机距离 ≥ MIN_DISTANCE 时显示（近景/第一人称完全隐藏，不挡路）。
 * 方位依据 ortho-verify.png：教师公寓/第一饭堂在西南校外（中环东路西侧），
 * 东体育场 ~(900,340)，广中医路校门在西北边界路，广药路沿东南边界。
 */
const MIN_DISTANCE = 170; // 相机到路牌的距离小于该值视为近景，隐藏
const SIGN_OPACITY = 0.78;

const SIGNS = [
  { id: 'sign-sw', dir: '西南', text: '教师公寓 · 第一饭堂', px: [330, 470] },
  { id: 'sign-e', dir: '东侧', text: '体育场', px: [880, 330] },
  { id: 'sign-nw', dir: '西北', text: '广中医路校门', px: [330, 80] },
  { id: 'sign-se', dir: '东南', text: '广药路方向', px: [800, 520] },
];

export function buildSignposts(layout) {
  const group = new THREE.Group();
  group.name = 'signposts';
  const outlineWorld = (layout.campus?.outlinePx || []).map(([px, py]) => pxToWorld(px, py));
  const items = [];

  for (const s of SIGNS) {
    const [x, z] = pxToWorld(s.px[0], s.px[1]);
    // 自检：路牌必须在校园轮廓外（不占校内空间）
    if (outlineWorld.length >= 3 && pointInPolygon(x, z, outlineWorld)) {
      console.warn(`[signposts] ${s.id} 落在轮廓内，跳过`);
      continue;
    }
    const el = document.createElement('div');
    el.className = 'signpost-label';
    el.dataset.sign = s.id;
    el.style.cssText = 'pointer-events:none;user-select:none;';
    const content = document.createElement('span');
    content.style.cssText = `
      display: inline-block;
      padding: 4px 12px;
      border-radius: 999px;
      background: rgba(255,255,255,.62);
      backdrop-filter: blur(4px);
      -webkit-backdrop-filter: blur(4px);
      color: #40525c;
      font-size: 12px;
      font-weight: 500;
      letter-spacing: .03em;
      border: 1px dashed rgba(90,106,117,.5);
      white-space: nowrap;
      opacity: ${SIGN_OPACITY};
    `;
    const dirEl = document.createElement('span');
    dirEl.style.cssText = 'color:#2f6f63;font-weight:700;margin-right:6px;';
    dirEl.textContent = s.dir;
    content.appendChild(dirEl);
    content.appendChild(document.createTextNode(s.text));
    el.appendChild(content);

    const label = new CSS2DObject(el);
    label.position.set(x, 10, z);
    label.userData = { signpost: true, id: s.id };
    group.add(label);
    // CSS2DRenderer 每帧会重写元素 display：可见性放在内层 span 上，外层由渲染器管理
    items.push({ id: s.id, el, inner: content, position: label.position });
  }

  return {
    group,
    items,
    /** 每帧按模式/相机距离更新可见性：轨道远/中景显示，近景与第一人称隐藏 */
    update(camera, mode) {
      for (const it of items) {
        const show = mode === 'orbit' && camera.position.distanceTo(it.position) >= MIN_DISTANCE;
        it.inner.style.display = show ? '' : 'none';
      }
    },
  };
}