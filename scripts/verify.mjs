// 交互冒烟测试：用 Playwright 驱动真实页面，检查关键交互。
// 用法: node scripts/verify.mjs [baseUrl]
import { createRequire } from 'node:module';
import path from 'node:path';
import fs from 'node:fs';

const require = createRequire(import.meta.url);
const here = decodeURIComponent(new URL('..', import.meta.url).pathname).replace(/^\/([A-Za-z]:)/, '$1').replace(/\/$/, '');
const url = process.argv[2] || 'http://127.0.0.1:4173/';
const chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe';

const { chromium } = require('playwright-core');
const results = [];
function check(name, ok, detail = '') {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`);
}

const SCALE = 0.42;
const ORIGIN = { x: 450, y: 322 };

const browser = await chromium.launch({
  executablePath: chrome,
  args: ['--headless=new', '--disable-gpu', '--use-gl=angle', '--enable-unsafe-swiftshader'],
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => {
  if (m.type() === 'error') errors.push('console: ' + m.text());
});
page.on('requestfailed', (r) => {
  const errText = r.failure()?.errorText || '';
  if (r.url().includes('favicon') || errText === 'net::ERR_ABORTED') return; // 忽略跳转卸载时取消的在途请求
  errors.push('requestfailed: ' + r.url() + (errText ? ` (${errText})` : ''));
});

await page.goto(url, { waitUntil: 'networkidle', timeout: 30000 });
await page.waitForFunction(() => !!window.__GZUCM__, { timeout: 15000 });
await page.waitForTimeout(1500);

check('初始化句柄存在', await page.evaluate(() => !!window.__GZUCM__));
check('加载浮层已移除', await page.evaluate(() => !document.getElementById('loading-overlay')));
check('页面无报错', errors.length === 0, errors.join(' | '));

// 1. 地标列表（5 个核心地标）
const listCount = await page.locator('#landmark-list .list-item').count();
check('地标列表 5 项', listCount === 5, `count=${listCount}`);

// 2. 点击列表项 → 卡片出现
await page.locator('#landmark-list .list-item').first().click();
await page.waitForTimeout(300);
check('点击列表弹出卡片', await page.evaluate(() => document.getElementById('landmark-card').classList.contains('is-open')));
check('卡片标题正确', (await page.locator('#landmark-card h2').textContent()) === '图书馆');

// 3. 切第一人称 → 相机位置变化（按 W）。用 evaluate 点击按钮：headless 下 locator 真实点击
//    会触发 canvas requestPointerLock 且指针捕获使后续 locator 点击被拦截。
//    先关掉步骤 2 打开的图书馆卡片，隔离"出生帧误弹卡"断言（残留卡片不属于本项）
await page.evaluate(() => document.querySelector('#landmark-card .card-close').click());
await page.waitForTimeout(150);
await page.evaluate(() => document.querySelector('#topbar .tb-btn[data-mode="walk"]').click());
await page.waitForTimeout(200);
// 3a. V2-4 修复：切入第一人称出生帧不得自动弹卡（出生点可能在触发圈内，需静默同步）
const spawnCard = await page.evaluate(() => ({
  cardOpen: document.getElementById('landmark-card').classList.contains('is-open'),
  mode: window.__GZUCM__.modes.mode,
}));
check('切入第一人称不自动弹卡', spawnCard.mode === 'walk' && !spawnCard.cardOpen, JSON.stringify(spawnCard));
const before = await page.evaluate(() => window.__GZUCM__.camera.position.toArray());
await page.keyboard.down('KeyW');
await page.waitForTimeout(600);
await page.keyboard.up('KeyW');
const after = await page.evaluate(() => window.__GZUCM__.camera.position.toArray());
const moved = Math.hypot(after[0] - before[0], after[2] - before[2]);
check('第一人称 WASD 能移动', moved > 1, `moved=${moved.toFixed(2)}`);

// 4. 碰撞：站到图书馆南侧，朝北走（yaw = 0 朝 -Z）；用造型 AABB 的南墙作为落点基准
const collisionInfo = await page.evaluate(() => {
  const g = window.__GZUCM__;
  const b = g.layout.buildings.find((x) => x.id === 'b-library');
  const SCALE = 1.099, ORIGIN = { x: 512, y: 360 };
  const cx = (b.centerPx[0] - ORIGIN.x) * SCALE;
  const cz = (b.centerPx[1] - ORIGIN.y) * SCALE;
  const halfD = b.sizePx[1] * 0.5 * SCALE;
  const bnd = g.bounds['b-library'];
  const aabbMaxZ = bnd ? bnd.max[2] : cz + halfD;
  g.modes.walk.setPosition(cx, aabbMaxZ + 6);
  g.modes.walk.setOrientation(0, 0);
  return { cx, cz, halfD, aabbMaxZ };
});
await page.keyboard.down('KeyW');
await page.waitForTimeout(900);
await page.keyboard.up('KeyW');
const posAfter = await page.evaluate(() => window.__GZUCM__.modes.walk.getPosition().toArray());
const wallZ = collisionInfo.cz + collisionInfo.halfD; // 名义外墙
const libBounds = await page.evaluate(() => window.__GZUCM__.bounds['b-library']);
const colZ = libBounds && libBounds.max ? libBounds.max[2] : wallZ; // 实际（旋转后 AABB）墙面
check(
  '撞建筑被挡住（不穿透）',
  posAfter[2] >= colZ + 1.2 - 0.05,
  `z=${posAfter[2].toFixed(2)}, 造型AABB墙=${colZ.toFixed(2)}, 名义墙=${wallZ.toFixed(2)}`
);

// 5. 校内边界：放到校园外往内走仍合法；从校内往外走不越过轮廓（只验证合法性函数不漏）
// 6. 走近地标自动弹卡片（博物馆）：沿 AABB 西侧外的南北向空地走廊向北走（yaw=0，朝 -Z），
//    走近判定按"到造型包围盒距离 <12m"。headless SwiftShader 帧率低（有效步速 ~1.1m/s），
//    起点放在走廊南端（盒外 ~19m），轮询卡片标题直到弹出（上限 40s）。
await page.evaluate(() => {
  const g = window.__GZUCM__;
  const bnd = g.bounds['b-museum'];
  const laneX = bnd.min[0] - 6; // 西侧走廊（避开建筑 AABB，距西墙 6m < 12m 触发距离）
  g.modes.walk.setPosition(laneX, bnd.max[2] + 18); // 盒外南端（距盒 ~19m，圈外）
  g.modes.walk.setOrientation(0, 0); // 朝 -Z（北），沿走廊走进触发范围
});
await page.keyboard.down('KeyW');
let approachTitle = '';
for (let i = 0; i < 80; i++) {
  await page.waitForTimeout(500);
  approachTitle = await page.evaluate(() => (document.getElementById('landmark-card').classList.contains('is-open') ? document.querySelector('#landmark-card h2').textContent : ''));
  if (approachTitle === '广东中医药博物馆') break;
}
await page.keyboard.up('KeyW');
const cardAfterApproach = await page.evaluate(() => ({
  open: document.getElementById('landmark-card').classList.contains('is-open'),
  title: document.querySelector('#landmark-card h2').textContent,
}));
check('走近地标自动弹卡片', approachTitle === '广东中医药博物馆' && cardAfterApproach.open, JSON.stringify(cardAfterApproach));

// 7. 切回轨道模式：测试里直接点按钮（Pointer Lock 下用 evaluate 触发，模拟用户点按钮）
await page.evaluate(() => document.querySelector('#topbar .tb-btn[data-mode="orbit"]').click());
await page.waitForTimeout(100);
check('可切回轨道模式', (await page.evaluate(() => window.__GZUCM__.modes.mode)) === 'orbit');
// headless 下切 walk 时 requestPointerLock 会成功且不会自动释放；显式退出，避免后续鼠标事件被锁定劫持
await page.evaluate(() => document.exitPointerLock?.());
await page.waitForTimeout(200);

// 7b. 操作提示条随模式切换（第一人称文案 → 轨道文案）
const walkHint = await page.evaluate(() => {
  document.querySelector('#topbar .tb-btn[data-mode="walk"]').click();
  const hb = window.__GZUCM__.hintbar;
  return { mode: hb.root.dataset.mode, text: hb.text, visible: hb.visible };
});
check('第一人称操作提示正确', walkHint.mode === 'walk' && walkHint.visible && walkHint.text.includes('WASD') && walkHint.text.includes('锁定视角'), JSON.stringify(walkHint));
await page.evaluate(() => document.exitPointerLock?.());
await page.evaluate(() => document.querySelector('#topbar .tb-btn[data-mode="orbit"]').click());
const orbitHint = await page.evaluate(() => {
  const hb = window.__GZUCM__.hintbar;
  return { mode: hb.root.dataset.mode, text: hb.text, visible: hb.visible };
});
check('轨道操作提示正确', orbitHint.mode === 'orbit' && orbitHint.visible && orbitHint.text.includes('滚轮缩放') && orbitHint.text.includes('悬停建筑'), JSON.stringify(orbitHint));

// 7c. 悬停普通建筑显示名称浮标：对学生活动中心 AABB 内采样点做投影+射线自检（pickAt 与悬停同一条射线），
//     找到确实命中学生活动中心的屏幕点后 mousemove，验证浮标；相机阻尼未到位时轮询重试。
await page.evaluate(() => {
  const g = window.__GZUCM__;
  const bd = g.bounds['b-dahuitang'];
  const cx = (bd.min[0] + bd.max[0]) / 2;
  const cz = (bd.min[2] + bd.max[2]) / 2;
  g.modes.setOrbitView({ targetPosition: [cx, 10, cz], distance: 150, azimuth: Math.PI * 0.9, polar: 0.9 }, true);
});
let hoverState = {};
let hoverPt = null;
for (let i = 0; i < 30; i++) {
  await page.waitForTimeout(400);
  const pt = await page.evaluate(() => {
    const g = window.__GZUCM__;
    const bd = g.bounds['b-dahuitang'];
    const cx = (bd.min[0] + bd.max[0]) / 2;
    const cz = (bd.min[2] + bd.max[2]) / 2;
    const sx = bd.max[0] - bd.min[0];
    const sz = bd.max[2] - bd.min[2];
    // 屋顶面采样：中心 + 内外偏移，找 pickAt 确认命中学生活动中心的点
    for (const [fx, fz] of [[0, 0], [0.15, 0], [-0.15, 0], [0, 0.15], [0, -0.15], [0.25, 0.1], [-0.25, -0.1]]) {
      const v = g.camera.position.clone().set(cx + fx * sx, bd.max[1] * 0.95, cz + fz * sz).project(g.camera);
      const x = ((v.x + 1) / 2) * window.innerWidth;
      const y = ((1 - v.y) / 2) * window.innerHeight;
      if (x < 40 || x > window.innerWidth - 40 || y < 60 || y > window.innerHeight - 60) continue;
      if (g.buildingHover.pickAt(x, y)?.name === 'b-dahuitang') return { x, y };
    }
    return null;
  });
  if (!pt) continue;
  hoverPt = pt;
  await page.mouse.move(pt.x + 2, pt.y + 2);
  await page.mouse.move(pt.x, pt.y);
  await page.waitForTimeout(200);
  hoverState = await page.evaluate(() => ({
    hoveredId: window.__GZUCM__.buildingHover.hoveredId,
    tipShown: document.getElementById('building-tip').style.display !== 'none',
    tipText: document.getElementById('building-tip').textContent,
    lock: !!document.pointerLockElement,
    cam: window.__GZUCM__.camera.position.toArray().map((n) => +n.toFixed(1)),
  }));
  if (hoverState.hoveredId === 'b-dahuitang') break;
}
check('悬停建筑显示名称', hoverState.hoveredId === 'b-dahuitang' && hoverState.tipShown && hoverState.tipText === '学生活动中心', JSON.stringify({ pt: hoverPt, ...hoverState }));
// 移开：选一个 pickAt 确认为空的屏幕点（左缘可能是列表 UI 或建筑，不能盲选）
const emptyPt = await page.evaluate(() => {
  const g = window.__GZUCM__;
  for (const [x, y] of [[1200, 120], [1300, 800], [700, 80], [500, 820], [1100, 500], [200, 700]]) {
    if (!g.buildingHover.pickAt(x, y)) return { x, y };
  }
  return { x: 1200, y: 120 };
});
await page.mouse.move(emptyPt.x + 2, emptyPt.y + 2);
await page.mouse.move(emptyPt.x, emptyPt.y);
await page.waitForTimeout(300);
const hoverCleared = await page.evaluate(() => ({
  cleared: window.__GZUCM__.buildingHover.hoveredId === null && document.getElementById('building-tip').style.display === 'none',
  lock: !!document.pointerLockElement,
}));
check('移开后恢复', hoverCleared.cleared, JSON.stringify(hoverCleared));

// 7d. 5 个地标逐项：点击列表 → 卡片标题正确 + 相机飞行到位 + 悬浮标签存在；
//     estimated 地标卡片显示待核对提示，ortho-osm 显示正射图校准。
//     另检查飞行后相机→地标连线不被其他建筑遮挡（线段-AABB slab 相交，跳过地标自身）。
await page.evaluate(() => {
  const g = window.__GZUCM__;
  // 线段 vs AABB（slab 法），跳过地标自身建筑
  g.__checkLineOfSight = (camPos, target, selfId) => {
    const selfKeys = new Set([selfId, `b-${selfId}`]);
    const dir = [target.x - camPos.x, target.y - camPos.y, target.z - camPos.z];
    const len = Math.hypot(...dir);
    const d = dir.map((v) => v / len);
    for (const [id, bd] of Object.entries(g.bounds)) {
      if (selfKeys.has(id)) continue;
      if (!bd.min || bd.max[1] < 4) continue; // 只考虑建筑体（跳过贴地景观）
      if (!id.startsWith('b-')) continue;
      let tmin = 0, tmax = len - 2; // 终点前 2m 容差
      let hit = true;
      for (let a = 0; a < 3; a++) {
        const o = [camPos.x, camPos.y, camPos.z][a];
        if (Math.abs(d[a]) < 1e-9) {
          if (o < bd.min[a] || o > bd.max[a]) { hit = false; break; }
        } else {
          let t1 = (bd.min[a] - o) / d[a];
          let t2 = (bd.max[a] - o) / d[a];
          if (t1 > t2) [t1, t2] = [t2, t1];
          tmin = Math.max(tmin, t1);
          tmax = Math.min(tmax, t2);
          if (tmin > tmax) { hit = false; break; }
        }
      }
      if (hit) return id;
    }
    return null;
  };
});
const lmExpect = [
  { id: 'library', name: '图书馆', conf: '正射图校准' },
  { id: 'museum', name: '广东中医药博物馆', conf: '正射图校准' },
  { id: 'river', name: '一河两岸', conf: '正射图校准' },
  { id: 'motto-stone', name: '校训石', conf: '位置为估算，待核对' },
  { id: 'tongxin-garden', name: '同心园', conf: '位置为估算，待核对' },
];
for (let k = 0; k < lmExpect.length; k++) {
  const exp = lmExpect[k];
  await page.locator('#landmark-list .list-item').nth(k).click();
  await page.waitForTimeout(1000); // flyTo 700ms + 阻尼余量
  const st = await page.evaluate((id) => {
    const g = window.__GZUCM__;
    const it = g.registry.getItem(id);
    const labelEl = it?.el;
    const camDist = Math.hypot(g.camera.position.x - it.position.x, g.camera.position.z - it.position.z);
    // 视线遮挡检查：相机 → 地标造型中心连线不穿过其他建筑（线段-AABB）
    let blockedBy = null;
    const bd = g.bounds[id] || g.bounds[`b-${id}`];
    if (bd) {
      const target = g.camera.position.clone().set((bd.min[0] + bd.max[0]) / 2, (bd.min[1] + bd.max[1]) / 2, (bd.min[2] + bd.max[2]) / 2);
      blockedBy = g.__checkLineOfSight(g.camera.position, target, id);
    }
    return {
      cardOpen: document.getElementById('landmark-card').classList.contains('is-open'),
      cardTitle: document.querySelector('#landmark-card h2').textContent,
      confText: document.querySelector('#landmark-card .card-confidence').textContent,
      labelExists: !!labelEl && labelEl.textContent === it.data.name,
      labelInDom: !!labelEl && document.body.contains(labelEl),
      camDist,
      blockedBy,
    };
  }, exp.id);
  const ok = st.cardOpen && st.cardTitle === exp.name && st.confText === exp.conf && st.labelExists && st.labelInDom && st.camDist < 300 && !st.blockedBy;
  check(`地标点击飞行/标签/卡片：${exp.name}`, ok, JSON.stringify(st));
}

// 8. 主题切换（用 evaluate 点击，避免 Pointer Lock/指针捕获拦截 locator 点击）
await page.evaluate(() => document.querySelector('#topbar .tb-btn[data-theme="cartoon"]').click());
await page.waitForTimeout(150);
const bg = await page.evaluate(() => window.__GZUCM__.scene.background.getHexString());
check('主题切换生效', bg === 'bde4ff', `bg=${bg}`);
await page.evaluate(() => document.querySelector('#topbar .tb-btn[data-theme="blueprint"]').click());

// 9. 小地图可收起
await page.evaluate(() => document.querySelector('#minimap .mm-toggle').click());
check('小地图可收起', await page.evaluate(() => document.getElementById('minimap').classList.contains('is-collapsed')));
await page.evaluate(() => document.querySelector('#minimap .mm-toggle').click());

// 9b. 搜索"医工楼"→ 下拉匹配 → Enter 飞行聚焦 + 高亮 + 名称浮标
await page.locator('#search-box .sb-input').fill('医工楼');
await page.waitForTimeout(200);
const searchState = await page.evaluate(() => window.__GZUCM__.search.getState());
check('搜索医工楼有匹配', searchState.open && searchState.count >= 1 && searchState.names[0] === '医工楼', JSON.stringify(searchState));
await page.keyboard.press('Enter');
let focusState = {};
for (let i = 0; i < 10; i++) {
  await page.waitForTimeout(400);
  focusState = await page.evaluate(() => {
    const g = window.__GZUCM__;
    const bd = g.bounds['b-gongke'];
    const cx = (bd.min[0] + bd.max[0]) / 2;
    const cz = (bd.min[2] + bd.max[2]) / 2;
    const camDist = Math.hypot(g.camera.position.x - cx, g.camera.position.z - cz);
    return {
      camDist,
      tip: document.getElementById('building-tip').textContent,
      tipShown: document.getElementById('building-tip').style.display !== 'none',
      mode: g.modes.mode,
    };
  });
  if (focusState.tipShown && focusState.tip === '医工楼') break;
}
check('搜索飞行聚焦医工楼+高亮', focusState.camDist < 260 && focusState.tip === '医工楼' && focusState.tipShown && focusState.mode === 'orbit', JSON.stringify(focusState));

// 9b-2. V2-1：搜索选中建筑后弹出信息卡片（含院系标签与核实状态）
const gongkeCard = await page.evaluate(() => ({
  open: document.getElementById('landmark-card').classList.contains('is-open'),
  title: document.querySelector('#landmark-card h2').textContent,
  kind: document.querySelector('#landmark-card .card-kind').textContent,
  summary: document.querySelector('#landmark-card .card-summary').textContent,
  depts: [...document.querySelectorAll('#landmark-card .card-dept')].map((e) => e.textContent),
  conf: document.querySelector('#landmark-card .card-confidence').textContent,
}));
check('V2-1 医工楼信息卡片', gongkeCard.open && gongkeCard.title === '医工楼' && gongkeCard.kind === '校园建筑' && gongkeCard.depts.includes('医学信息工程学院') && gongkeCard.summary.includes('生物医学工程') && gongkeCard.conf === '官网核实', JSON.stringify(gongkeCard));

// 9b-3. V2-1：点击场景内普通建筑（学生活动中心）弹卡。复用悬停测试的投影采样法找命中点。
await page.evaluate(() => {
  const g = window.__GZUCM__;
  const bd = g.bounds['b-dahuitang'];
  const cx = (bd.min[0] + bd.max[0]) / 2;
  const cz = (bd.min[2] + bd.max[2]) / 2;
  g.modes.setOrbitView({ targetPosition: [cx, 10, cz], distance: 150, azimuth: Math.PI * 0.9, polar: 0.9 }, true);
});
let hallCard = {};
for (let i = 0; i < 30; i++) {
  await page.waitForTimeout(400);
  const pt = await page.evaluate(() => {
    const g = window.__GZUCM__;
    const bd = g.bounds['b-dahuitang'];
    const cx = (bd.min[0] + bd.max[0]) / 2;
    const cz = (bd.min[2] + bd.max[2]) / 2;
    const sx = bd.max[0] - bd.min[0];
    const sz = bd.max[2] - bd.min[2];
    for (const [fx, fz] of [[0, 0], [0.15, 0], [-0.15, 0], [0, 0.15], [0, -0.15]]) {
      const v = g.camera.position.clone().set(cx + fx * sx, bd.max[1] * 0.95, cz + fz * sz).project(g.camera);
      const x = ((v.x + 1) / 2) * window.innerWidth;
      const y = ((1 - v.y) / 2) * window.innerHeight;
      if (x < 40 || x > window.innerWidth - 40 || y < 60 || y > window.innerHeight - 60) continue;
      if (g.buildingHover.pickAt(x, y)?.name === 'b-dahuitang') return { x, y };
    }
    return null;
  });
  if (!pt) continue;
  await page.mouse.click(pt.x, pt.y);
  await page.waitForTimeout(250);
  hallCard = await page.evaluate(() => ({
    open: document.getElementById('landmark-card').classList.contains('is-open'),
    title: document.querySelector('#landmark-card h2').textContent,
    kind: document.querySelector('#landmark-card .card-kind').textContent,
    conf: document.querySelector('#landmark-card .card-confidence').textContent,
  }));
  if (hallCard.open && hallCard.title === '学生活动中心') break;
}
check('V2-1 点击学生活动中心弹建筑卡片', hallCard.open && hallCard.title === '学生活动中心' && hallCard.kind === '校园建筑' && hallCard.conf === '官网核实', JSON.stringify(hallCard));

// 9c. 回到全景：复位到初始鸟瞰机位并清除高亮/卡片
await page.evaluate(() => document.querySelector('#topbar .tb-btn[data-action="overview"]').click());
let overviewState = {};
for (let i = 0; i < 15; i++) {
  await page.waitForTimeout(400); // 平滑飞行阻尼到位（兼容 SwiftShader 低帧率）
  overviewState = await page.evaluate(() => {
    const g = window.__GZUCM__;
    const p = g.camera.position;
    const initDist = Math.hypot(120, 300, 280);
    return {
      dist: +Math.hypot(p.x, p.y, p.z).toFixed(1),
      initDist: +initDist.toFixed(1),
      y: +p.y.toFixed(1),
      tipHidden: document.getElementById('building-tip').style.display === 'none',
      cardClosed: !document.getElementById('landmark-card').classList.contains('is-open'),
      hoverCleared: g.buildingHover.hoveredId === null,
      mode: g.modes.mode,
    };
  });
  if (Math.abs(overviewState.dist - overviewState.initDist) < 40 && overviewState.y > 250) break;
}
check('回到全景复位+清高亮', Math.abs(overviewState.dist - overviewState.initDist) < 40 && overviewState.y > 250 && overviewState.tipHidden && overviewState.cardClosed && overviewState.hoverCleared && overviewState.mode === 'orbit', JSON.stringify(overviewState));

// 10. 手机视口可打开
await page.setViewportSize({ width: 390, height: 844 });
await page.waitForTimeout(400);
check('手机视口下页面仍可渲染', await page.evaluate(() => !!document.querySelector('#app canvas') && window.innerWidth === 390));

// 10b. 小屏响应式：无横向溢出；标题/顶栏/列表互不重叠；小地图默认收起或缩小
const mobileLayout = await page.evaluate(() => {
  const rect = (sel) => document.querySelector(sel)?.getBoundingClientRect() || null;
  const overlap = (a, b) => a && b && a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
  const hud = rect('.hud-title');
  const topbar = rect('#topbar');
  const list = rect('#landmark-list');
  const search = rect('#search-box');
  const mm = document.getElementById('minimap');
  const mmRect = mm.getBoundingClientRect();
  return {
    noHScroll: document.documentElement.scrollWidth <= window.innerWidth + 1,
    hudTopbarOverlap: overlap(hud, topbar),
    hudListOverlap: overlap(hud, list),
    topbarListOverlap: overlap(topbar, list),
    searchOverlaps: overlap(search, hud) || overlap(search, topbar) || overlap(search, list),
    searchInScreen: search.right <= window.innerWidth + 1 && search.left >= -1,
    topbarInScreen: topbar.right <= window.innerWidth + 1 && topbar.left >= -1,
    listInScreen: list.right <= window.innerWidth + 1,
    mmSmall: mm.classList.contains('is-collapsed') || mmRect.width <= 160,
  };
});
check('小屏无横向溢出/控件不重叠', mobileLayout.noHScroll && !mobileLayout.hudTopbarOverlap && !mobileLayout.hudListOverlap && !mobileLayout.topbarListOverlap && !mobileLayout.searchOverlaps && mobileLayout.searchInScreen && mobileLayout.topbarInScreen && mobileLayout.listInScreen, JSON.stringify(mobileLayout));
check('小屏小地图收起或缩小', mobileLayout.mmSmall, JSON.stringify({ mmSmall: mobileLayout.mmSmall }));

// 10c. 小屏卡片居底且不与列表重叠
await page.locator('#landmark-list .list-item').first().click();
await page.waitForTimeout(500);
const mobileCard = await page.evaluate(() => {
  const card = document.getElementById('landmark-card').getBoundingClientRect();
  const list = document.getElementById('landmark-list').getBoundingClientRect();
  const overlap = card.left < list.right && list.left < card.right && card.top < list.bottom && list.top < card.bottom;
  return {
    nearBottom: window.innerHeight - card.bottom < 24,
    inScreen: card.left >= -1 && card.right <= window.innerWidth + 1,
    listOverlap: overlap,
    noHScroll: document.documentElement.scrollWidth <= window.innerWidth + 1,
  };
});
check('小屏卡片居底不压列表', mobileCard.nearBottom && mobileCard.inScreen && !mobileCard.listOverlap && mobileCard.noHScroll, JSON.stringify(mobileCard));
await page.evaluate(() => document.querySelector('#landmark-card .card-close').click());
await page.setViewportSize({ width: 1440, height: 900 });

// 11. V2-4：外围方位路牌 —— 轨道远景显示 4 块、第一人称隐藏、不进碰撞体、轮廓/tracks 不变
await page.waitForTimeout(400);
const signOverview = await page.evaluate(() => {
  const g = window.__GZUCM__;
  const labels = [...document.querySelectorAll('.signpost-label')];
  const shown = labels.filter((el) => el.firstElementChild && el.firstElementChild.style.display !== 'none');
  let meshCount = 0;
  g.signposts.group.traverse((o) => { if (o.isMesh) meshCount++; });
  return {
    total: labels.length,
    shown: shown.length,
    texts: shown.map((el) => el.textContent),
    meshCount,
    tracks: (g.layout.tracks || []).length,
    outlineLen: g.layout.campus.outlinePx.length,
  };
});
check('V2-4 轨道远景方位路牌可见', signOverview.total === 4 && signOverview.shown === 4 && signOverview.meshCount === 0 && signOverview.tracks === 0 && signOverview.texts.some((t) => t.includes('教师公寓')) && signOverview.texts.some((t) => t.includes('体育场')), JSON.stringify(signOverview));
await page.evaluate(() => document.querySelector('#topbar .tb-btn[data-mode="walk"]').click());
await page.waitForTimeout(300);
const signWalk = await page.evaluate(() => {
  const labels = [...document.querySelectorAll('.signpost-label')];
  return labels.filter((el) => el.firstElementChild && el.firstElementChild.style.display !== 'none').length;
});
check('V2-4 第一人称路牌隐藏', signWalk === 0, `shown=${signWalk}`);
await page.evaluate(() => document.exitPointerLock?.());
await page.evaluate(() => document.querySelector('#topbar .tb-btn[data-mode="orbit"]').click());
await page.waitForTimeout(200);

// 12. V2-4：直达分享链接 —— ?focus=b-gongke&theme=realistic 自动写实主题 + 医工楼卡片 + 分享复制反馈
await page.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin: new URL(url).origin });
await page.goto(url + '?focus=b-gongke&theme=realistic', { waitUntil: 'networkidle', timeout: 30000 });
await page.waitForFunction(() => !!window.__GZUCM__, { timeout: 15000 });
await page.waitForTimeout(2200); // 飞行 700ms + 高亮 750ms + 阻尼余量
const deepLink = await page.evaluate(() => {
  const g = window.__GZUCM__;
  return {
    theme: g.themes.current,
    bg: g.scene.background.getHexString(),
    mode: g.modes.mode,
    cardOpen: document.getElementById('landmark-card').classList.contains('is-open'),
    cardTitle: document.querySelector('#landmark-card h2').textContent,
    shareId: g.cards.shareId,
    topbarRealistic: document.querySelector('#topbar .tb-btn[data-theme="realistic"]').classList.contains('is-active'),
  };
});
check('V2-4 直达链接自动定位+主题', deepLink.theme === 'realistic' && deepLink.bg === 'cfe0ea' && deepLink.mode === 'orbit' && deepLink.cardOpen && deepLink.cardTitle === '医工楼' && deepLink.shareId === 'b-gongke' && deepLink.topbarRealistic, JSON.stringify(deepLink));
await page.evaluate(() => document.querySelector('#landmark-card .card-share').click());
await page.waitForTimeout(300);
const shareState = await page.evaluate(async () => {
  let clip = '';
  try { clip = await navigator.clipboard.readText(); } catch { clip = '(read-denied)'; }
  return {
    btnText: document.querySelector('#landmark-card .card-share').textContent,
    copiedClass: document.querySelector('#landmark-card .card-share').classList.contains('is-copied'),
    clip,
  };
});
check('V2-4 分享复制直达链接', shareState.btnText === '已复制' && shareState.copiedClass && shareState.clip.includes('focus=b-gongke') && shareState.clip.includes('theme=realistic'), JSON.stringify(shareState));
// 按钮文案 1.6s 后恢复
await page.waitForTimeout(1800);
check('V2-4 分享按钮文案恢复', (await page.evaluate(() => document.querySelector('#landmark-card .card-share').textContent)) === '分享');
// 无效参数不报错：?focus=不存在的id&theme=无效值 → 保持默认白模、无卡片
await page.goto(url + '?focus=no-such-id&theme=neon', { waitUntil: 'networkidle', timeout: 30000 });
await page.waitForFunction(() => !!window.__GZUCM__, { timeout: 15000 });
await page.waitForTimeout(1200);
const badParams = await page.evaluate(() => ({
  theme: window.__GZUCM__.themes.current,
  cardOpen: document.getElementById('landmark-card').classList.contains('is-open'),
}));
check('V2-4 无效直达参数安全忽略', badParams.theme === 'blueprint' && !badParams.cardOpen, JSON.stringify(badParams));

// 13. 教学楼 A/B 栋实景更正与二层以上架空连廊专项验收
await page.goto(url, { waitUntil: 'networkidle', timeout: 30000 });
await page.waitForFunction(() => !!window.__GZUCM__, { timeout: 15000 });
await page.waitForTimeout(1200);

// 13a. 教学楼 A/B 栋命名与核实状态
const teachingMeta = await page.evaluate(() => {
  const g = window.__GZUCM__;
  const byId = Object.fromEntries((g.layout.buildings || []).map((b) => [b.id, b]));
  const ids = ['b-weiming3', 'b-weiming1', 'b-weiming2', 'b-jiaoxue'];
  return ids.map((id) => ({
    id,
    label: byId[id]?.label || '',
    confidence: byId[id]?.confidence || '',
    summary: byId[id]?.summary || '',
  }));
});
const teachingMetaOk =
  teachingMeta.every((b) => !b.label.includes('图上未标注') && b.confidence === 'verified' && b.summary.includes('连廊')) &&
  teachingMeta.filter((b) => ['b-weiming3', 'b-weiming1'].includes(b.id)).every((b) => b.label.includes('教学楼A栋')) &&
  teachingMeta.filter((b) => ['b-weiming2', 'b-jiaoxue'].includes(b.id)).every((b) => b.label.includes('教学楼B栋'));
check('教学楼A/B栋命名与verified状态', teachingMetaOk, JSON.stringify(teachingMeta.map((b) => `${b.id}:${b.label}(${b.confidence})`)));

// 13b. 搜索"教学楼"同时匹配 A栋 与 B栋
await page.locator('#search-box .sb-input').fill('教学楼');
await page.waitForTimeout(200);
const teachSearch = await page.evaluate(() => window.__GZUCM__.search.getState());
check(
  '搜索教学楼同时匹配A栋和B栋',
  teachSearch.open && teachSearch.names.some((n) => n.includes('教学楼A栋')) && teachSearch.names.some((n) => n.includes('教学楼B栋')),
  JSON.stringify(teachSearch)
);

// 13c. 搜索"教学楼B栋"可正常聚焦并弹卡
await page.locator('#search-box .sb-input').fill('教学楼B栋');
await page.waitForTimeout(200);
const bSearch = await page.evaluate(() => window.__GZUCM__.search.getState());
await page.keyboard.press('Enter');
await page.waitForTimeout(1500);
const bFocus = await page.evaluate(() => {
  const g = window.__GZUCM__;
  const cardTitle = document.querySelector('#landmark-card h2')?.textContent || '';
  const cardConf = document.querySelector('#landmark-card .card-confidence')?.textContent || '';
  const cardSummary = document.querySelector('#landmark-card .card-summary')?.textContent || '';
  const tip = document.getElementById('building-tip')?.textContent || '';
  const tipShown = document.getElementById('building-tip')?.style.display !== 'none';
  const target = g.layout.buildings.find((b) => b.label === cardTitle);
  const bd = target ? g.bounds[target.id] : null;
  const camDist = bd ? Math.hypot(g.camera.position.x - (bd.min[0] + bd.max[0]) / 2, g.camera.position.z - (bd.min[2] + bd.max[2]) / 2) : Infinity;
  return {
    searchCount: window.__GZUCM__.search.getState().count,
    cardOpen: document.getElementById('landmark-card').classList.contains('is-open'),
    cardTitle,
    cardConf,
    hasSkybridgeSummary: cardSummary.includes('连廊'),
    tip,
    tipShown,
    camDist: +camDist.toFixed(1),
    mode: g.modes.mode,
  };
});
check(
  '搜索教学楼B栋聚焦并弹卡',
  bSearch.count >= 2 && bFocus.cardOpen && bFocus.cardTitle.includes('教学楼B栋') && bFocus.cardConf === '官网核实' && bFocus.hasSkybridgeSummary && bFocus.tipShown && bFocus.tip.includes('教学楼B栋') && bFocus.camDist < 260 && bFocus.mode === 'orbit',
  JSON.stringify(bFocus)
);

// 13d. 架空连廊造型、底层净空 >=4.5m 与三主题换色
const skyCheck = await page.evaluate(() => {
  const g = window.__GZUCM__;
  const grp = g.skybridges;
  if (!grp) return { ok: false, reason: 'no skybridges group' };
  const missingTheme = [];
  const bodies = [];
  grp.updateMatrixWorld(true);
  grp.traverse((o) => {
    if (!o.isMesh) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    const hasKey = !!o.userData?.themeKey && mats.every((m) => !!m?.userData?.themeKey);
    if (!hasKey) missingTheme.push(o.name || o.geometry?.type);
    if (o.userData?.isSkybridgeBody) {
      const box = o.geometry.boundingBox || (o.geometry.computeBoundingBox(), o.geometry.boundingBox);
      const minY = box.min.y + o.position.y;
      bodies.push({ parent: o.parent?.name, minY: +minY.toFixed(2) });
    }
  });
  const clearances = grp.children.map((c) => ({ id: c.name, clearanceY: +Number(c.userData?.clearanceY || 0).toFixed(2) }));
  return {
    count: grp.children.length,
    missingTheme,
    bodies,
    clearances,
    ok: grp.children.length === 4 && missingTheme.length === 0 && bodies.length === 4 && bodies.every((b) => b.minY >= 4.5) && clearances.every((c) => c.clearanceY >= 4.5),
  };
});
check('架空连廊造型与底层净空≥4.5m', skyCheck.ok, JSON.stringify(skyCheck));

const skyThemeColors = {};
for (const theme of ['blueprint', 'realistic', 'cartoon']) {
  await page.evaluate((t) => window.__GZUCM__.themes.apply(t), theme);
  await page.waitForTimeout(100);
  skyThemeColors[theme] = await page.evaluate(() => {
    let hex = null;
    window.__GZUCM__.skybridges.traverse((o) => {
      if (!hex && o.isMesh && o.userData?.isSkybridgeBody) {
        const m = Array.isArray(o.material) ? o.material[0] : o.material;
        hex = m?.color?.getHexString() || null;
      }
    });
    return hex;
  });
}
await page.evaluate(() => window.__GZUCM__.themes.apply('blueprint'));
check(
  '架空连廊三主题换色正常',
  skyThemeColors.blueprint === 'ffffff' && skyThemeColors.realistic === 'e3dccd' && skyThemeColors.cartoon === 'fff7e6',
  JSON.stringify(skyThemeColors)
);

// 13e. 第一人称从架空连廊下方穿过不被挡住
await page.evaluate(() => document.querySelector('#landmark-card .card-close')?.click());
await page.evaluate(() => document.querySelector('#topbar .tb-btn[data-mode="walk"]').click());
await page.waitForTimeout(200);
const underValid = await page.evaluate(() => {
  const g = window.__GZUCM__;
  const SCALE = 1.099, OX = 512, OY = 360;
  return (g.layout.skybridges || []).map((sb) => {
    const mx = sb.id === 'sb-ab-south' ? 13.4 : ((sb.fromPx[0] + sb.toPx[0]) / 2 - OX) * SCALE;
    const mz = sb.id === 'sb-ab-south' ? -126.4 : ((sb.fromPx[1] + sb.toPx[1]) / 2 - OY) * SCALE;
    return { id: sb.id, x: +mx.toFixed(1), z: +mz.toFixed(1), valid: g.modes.walk.isValid(mx, mz) };
  });
});
const sbStart = await page.evaluate(() => {
  const g = window.__GZUCM__;
  const sb = g.layout.skybridges.find((s) => s.id === 'sb-a-ns');
  const SCALE = 1.099, OX = 512, OY = 360;
  const mx = ((sb.fromPx[0] + sb.toPx[0]) / 2 - OX) * SCALE;
  const mz = ((sb.fromPx[1] + sb.toPx[1]) / 2 - OY) * SCALE;
  g.modes.walk.setPosition(mx - 6.1, mz); // 连廊西侧外
  g.modes.walk.setOrientation(-Math.PI / 2, 0); // 朝东 (+X)
  return { mx, mz, startX: mx - 6.1, targetX: mx + 5.9 };
});
await page.keyboard.down('ShiftLeft');
await page.keyboard.down('KeyW');
let curX = sbStart.startX;
for (let i = 0; i < 60; i++) {
  await page.waitForTimeout(300);
  curX = await page.evaluate(() => window.__GZUCM__.modes.walk.getPosition().x);
  if (curX > sbStart.targetX) break;
}
await page.keyboard.up('KeyW');
await page.keyboard.up('ShiftLeft');
check(
  '第一人称可穿过架空连廊下方',
  underValid.length === 4 && underValid.every((u) => u.valid) && curX > sbStart.targetX,
  JSON.stringify({ underValid, startX: +sbStart.startX.toFixed(1), endX: +curX.toFixed(1), targetX: +sbStart.targetX.toFixed(1) })
);
await page.evaluate(() => document.exitPointerLock?.());
await page.evaluate(() => document.querySelector('#topbar .tb-btn[data-mode="orbit"]').click());
await page.waitForTimeout(200);

// 13f. 教学楼A栋（南段）切第一人称避开药王山抬升台地 + 不可走入山体内部
await page.locator('#search-box .sb-input').fill('教学楼A栋（南段）');
await page.waitForTimeout(200);
await page.keyboard.press('Enter');
for (let i = 0; i < 20; i++) {
  await page.waitForTimeout(300);
  const arrived = await page.evaluate(() => {
    const g = window.__GZUCM__;
    const bd = g.bounds['b-weiming1'];
    if (!bd) return false;
    const cx = (bd.min[0] + bd.max[0]) / 2;
    const cz = (bd.min[2] + bd.max[2]) / 2;
    const t = g.modes.orbit.getState().target;
    return Math.hypot(t[0] - cx, t[2] - cz) < 10;
  });
  if (arrived) break;
}
await page.evaluate(() => document.querySelector('#landmark-card .card-close')?.click());
await page.evaluate(() => document.querySelector('#topbar .tb-btn[data-mode="walk"]').click());
await page.waitForTimeout(250);
const ywSpawn = await page.evaluate(() => {
  const g = window.__GZUCM__;
  const SCALE = 1.099, OX = 512, OY = 360;
  const yw = g.layout.greenZones.find((z) => z.id === 'green-yaowang');
  const pts = yw.pointsPx.map(([px, py]) => [(px - OX) * SCALE, (py - OY) * SCALE]);
  const hcx = pts.reduce((s, p) => s + p[0], 0) / pts.length;
  const hcz = pts.reduce((s, p) => s + p[1], 0) / pts.length;
  const tier1 = pts.map(([x, z]) => [hcx + (x - hcx) * 0.72, hcz + (z - hcz) * 0.72]);
  const pointInPoly = (x, z, poly) => {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [xi, zi] = poly[i], [xj, zj] = poly[j];
      if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
    }
    return inside;
  };
  const nearPoly = (x, z, poly, pad) => {
    if (pointInPoly(x, z, poly)) return true;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [ax, az] = poly[j], [bx, bz] = poly[i];
      const vx = bx - ax, vz = bz - az, l2 = vx * vx + vz * vz;
      let t = l2 > 0 ? ((x - ax) * vx + (z - az) * vz) / l2 : 0;
      t = Math.max(0, Math.min(1, t));
      if (Math.hypot(x - (ax + t * vx), z - (az + t * vz)) < pad) return true;
    }
    return false;
  };
  const pos = g.modes.walk.getPosition();
  const bd = g.bounds['b-weiming1'];
  const tx = (bd.min[0] + bd.max[0]) / 2;
  const tz = (bd.min[2] + bd.max[2]) / 2;
  const sightBlocked = [0.25, 0.5, 0.75].some((t) => pointInPoly(pos.x + (tx - pos.x) * t, pos.z + (tz - pos.z) * t, tier1));
  const maxZ = Math.max(...tier1.map((p) => p[1]));
  return {
    spawn: [+pos.x.toFixed(1), +pos.z.toFixed(1)],
    inOrNearHill: nearPoly(pos.x, pos.z, tier1, 1.2),
    spawnValid: g.modes.walk.isValid(pos.x, pos.z),
    sightBlocked,
    centroidValid: g.modes.walk.isValid(hcx, hcz),
    hcx,
    hcz,
    maxZ,
    tier1,
  };
});
check(
  '教学楼A栋南段第一人称出生避开药王山',
  !ywSpawn.inOrNearHill && ywSpawn.spawnValid && !ywSpawn.sightBlocked,
  JSON.stringify({ spawn: ywSpawn.spawn, inOrNearHill: ywSpawn.inOrNearHill, spawnValid: ywSpawn.spawnValid, sightBlocked: ywSpawn.sightBlocked })
);

// 站在药王山南侧外 4m 朝北冲刺，验证被山体台地挡住不进入
const walkStart = await page.evaluate(({ hcx, maxZ }) => {
  const g = window.__GZUCM__;
  const sz = maxZ + 4;
  g.modes.walk.setPosition(hcx, sz);
  g.modes.walk.setOrientation(0, 0);
  return { x: +hcx.toFixed(1), z: +sz.toFixed(1), startValid: g.modes.walk.isValid(hcx, sz) };
}, ywSpawn);
await page.keyboard.down('ShiftLeft');
await page.keyboard.down('KeyW');
for (let i = 0; i < 6; i++) {
  await page.waitForTimeout(250);
}
await page.keyboard.up('KeyW');
await page.keyboard.up('ShiftLeft');
const ywWalkAfter = await page.evaluate((tier1) => {
  const g = window.__GZUCM__;
  const pos = g.modes.walk.getPosition();
  let inside = false;
  for (let i = 0, j = tier1.length - 1; i < tier1.length; j = i++) {
    const [xi, zi] = tier1[i], [xj, zj] = tier1[j];
    if ((zi > pos.z) !== (zj > pos.z) && pos.x < ((xj - xi) * (pos.z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return { pos: [+pos.x.toFixed(1), +pos.z.toFixed(1)], inside, valid: g.modes.walk.isValid(pos.x, pos.z) };
}, ywSpawn.tier1);
check(
  '第一人称不可走入药王山台地',
  !ywSpawn.centroidValid && walkStart.startValid && !ywWalkAfter.inside && ywWalkAfter.valid,
  JSON.stringify({ centroidValid: ywSpawn.centroidValid, start: walkStart, after: ywWalkAfter })
);
await page.evaluate(() => document.exitPointerLock?.());
await page.evaluate(() => document.querySelector('#topbar .tb-btn[data-mode="orbit"]').click());
await page.waitForTimeout(200);

check('V2-4 全程控制台零报错', errors.length === 0, errors.join(' | '));

await page.screenshot({ path: path.join(here, 'shot-verify.png') });
await browser.close();

const failed = results.filter((r) => !r.ok);
const outDir = path.join(here, 'verify-report');
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, 'report.json'), JSON.stringify({ url, results, errors }, null, 2));
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
