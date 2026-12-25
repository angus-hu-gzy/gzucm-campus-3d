// V2-3 移动端第一人称触控实测：390×844 手机视口 + 触控（pointer: coarse）
// 覆盖：摇杆可见/拖拽前进驱动相机/右侧拖拽转视角/双指隔离/碰撞/卡片-摇杆不重叠/切回隐藏/零报错
// 用法: 先 npm.cmd run preview，再 node scripts/mobile-walk-check.mjs [baseUrl]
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

const browser = await chromium.launch({
  executablePath: chrome,
  args: ['--headless=new', '--disable-gpu', '--use-gl=angle', '--enable-unsafe-swiftshader'],
});
// 手机上下文：390×844 + hasTouch → matchMedia('(pointer: coarse)') 命中
const context = await browser.newContext({
  viewport: { width: 390, height: 844 },
  hasTouch: true,
  isMobile: true,
  deviceScaleFactor: 2,
});
const page = await context.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => {
  if (m.type() === 'error') errors.push('console: ' + m.text());
});
page.on('requestfailed', (r) => {
  if (!r.url().includes('favicon')) errors.push('requestfailed: ' + r.url());
});

// 通过 CDP 派发真实 touch 事件（浏览器合成 Pointer Events，pointerId 天然隔离）
const cdp = await context.newCDPSession(page);
const touch = (type, points) =>
  cdp.send('Input.dispatchTouchEvent', {
    type,
    touchPoints: points.map(([x, y, id]) => ({ x, y, id, radiusX: 4, radiusY: 4, force: 1 })),
  });
async function dragTouch(from, to, steps = 6, holdMs = 0) {
  await touch('touchStart', [[from[0], from[1], from[2] ?? 1]]);
  for (let i = 1; i <= steps; i++) {
    const x = from[0] + ((to[0] - from[0]) * i) / steps;
    const y = from[1] + ((to[1] - from[1]) * i) / steps;
    await touch('touchMove', [[x, y, from[2] ?? 1]]);
    await page.waitForTimeout(30);
  }
  if (holdMs) await page.waitForTimeout(holdMs);
  await touch('touchEnd', []);
}

await page.goto(url, { waitUntil: 'networkidle', timeout: 30000 });
await page.waitForTimeout(1500);
fs.mkdirSync(path.join(here, 'debug'), { recursive: true });

check('手机视口初始化无报错', (await page.evaluate(() => !!window.__GZUCM__)) && errors.length === 0, errors.join(' | '));
check('粗指针媒体查询命中', await page.evaluate(() => matchMedia('(pointer: coarse)').matches));

// 1. 轨道模式下摇杆完全隐藏
const orbitJoystick = await page.evaluate(() => {
  const el = document.getElementById('touch-joystick');
  return { exists: !!el, display: el ? getComputedStyle(el).display : 'none' };
});
check('轨道模式摇杆隐藏', orbitJoystick.exists && orbitJoystick.display === 'none', JSON.stringify(orbitJoystick));

// 2. 切第一人称：摇杆可见 + 提示文案更新。
//    先把轨道注视点设到同心园中心，让 walk 出生点必然落在其 22m 触发圈内（复现出生帧误弹卡 Bug 场景）
await page.evaluate(() => {
  const g = window.__GZUCM__;
  const it = g.registry.getItem('tongxin-garden');
  g.modes.setOrbitView({ targetPosition: [it.position.x, 0, it.position.z], distance: 120, azimuth: 0.7, polar: 0.9 }, true);
});
await page.waitForTimeout(300);
await page.evaluate(() => document.querySelector('#topbar .tb-btn[data-mode="walk"]').click());
await page.waitForTimeout(400);
const walkState = await page.evaluate(() => {
  const g = window.__GZUCM__;
  const el = document.getElementById('touch-joystick');
  const r = el.getBoundingClientRect();
  const it = g.registry.getItem('tongxin-garden');
  const pos = g.modes.walk.getPosition();
  return {
    mode: g.modes.mode,
    display: getComputedStyle(el).display,
    visible: g.touchControls.visible,
    rect: { left: r.left, top: r.top, width: r.width, height: r.height },
    inScreen: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight,
    hintText: g.hintbar.text,
    hintMode: g.hintbar.root.dataset.mode,
    bodyTouchClass: document.body.classList.contains('walk-touch'),
    lock: !!document.pointerLockElement,
    cardOpen: document.getElementById('landmark-card').classList.contains('is-open'),
    distToTongxin: +Math.hypot(pos.x - it.position.x, pos.z - it.position.z).toFixed(1),
    tongxinApproached: it.approached,
  };
});
check('第一人称摇杆可见（左下角）', walkState.mode === 'walk' && walkState.display === 'block' && walkState.visible && walkState.inScreen && walkState.rect.left < 100 && walkState.rect.top > 500, JSON.stringify(walkState));
check('触控提示文案更新', walkState.hintMode === 'walk' && walkState.hintText === '左下摇杆行走 · 右侧拖拽转视角', walkState.hintText);
check('移动端不请求指针锁定', !walkState.lock);
// V2-4 修复断言：出生在触发圈内（dist<22）→ 不弹卡，且 approached 已被静默同步为 true
check('切入第一人称不自动弹卡（出生在触发圈内）', !walkState.cardOpen && walkState.distToTongxin < 22 && walkState.tongxinApproached === true, JSON.stringify({ cardOpen: walkState.cardOpen, dist: walkState.distToTongxin, approached: walkState.tongxinApproached }));
await page.screenshot({ path: path.join(here, 'debug', 'shot-mobile-walk-joystick.png') });

// 3. 摇杆拖拽前进 → 相机位置变化（按住满推 700ms）
const jr = walkState.rect;
const jcx = jr.left + jr.width / 2;
const jcy = jr.top + jr.height / 2;
const posBefore = await page.evaluate(() => window.__GZUCM__.camera.position.toArray());
await touch('touchStart', [[jcx, jcy, 1]]);
await touch('touchMove', [[jcx, jcy - 44, 1]]); // 向上满推 = 前进
await page.waitForTimeout(700);
const vecHeld = await page.evaluate(() => window.__GZUCM__.modes.walk.getMoveVector());
const posAfter = await page.evaluate(() => window.__GZUCM__.camera.position.toArray());
await touch('touchEnd', []);
await page.waitForTimeout(200);
const vecReleased = await page.evaluate(() => window.__GZUCM__.modes.walk.getMoveVector());
const movedDist = Math.hypot(posAfter[0] - posBefore[0], posAfter[2] - posBefore[2]);
check('摇杆推前进相机移动', movedDist > 1 && vecHeld.moveZ > 0.8, `moved=${movedDist.toFixed(2)}, vec=${JSON.stringify(vecHeld)}`);
check('松手摇杆向量归零', vecReleased.moveX === 0 && vecReleased.moveZ === 0, JSON.stringify(vecReleased));

// 4. 画布右侧单指拖拽 → 相机朝向变化（摇杆不动）
const dirBefore = await page.evaluate(() => window.__GZUCM__.camera.getWorldDirection(window.__GZUCM__.camera.position.clone()).toArray());
const posBeforeLook = await page.evaluate(() => window.__GZUCM__.camera.position.toArray());
await dragTouch([320, 420], [200, 420], 8, 400);
await page.waitForTimeout(300);
const dirAfter = await page.evaluate(() => window.__GZUCM__.camera.getWorldDirection(window.__GZUCM__.camera.position.clone()).toArray());
const posAfterLook = await page.evaluate(() => window.__GZUCM__.camera.position.toArray());
const turned = Math.hypot(dirAfter[0] - dirBefore[0], dirAfter[2] - dirBefore[2]);
const drifted = Math.hypot(posAfterLook[0] - posBeforeLook[0], posAfterLook[2] - posBeforeLook[2]);
check('右侧拖拽转视角', turned > 0.05, `turned=${turned.toFixed(3)}`);
check('转视角不带动位移', drifted < 0.5, `drift=${drifted.toFixed(3)}`);

// 5. 双指隔离：左手按住摇杆前进 + 右半屏另一指拖拽转视角，互不干扰
const both0 = await page.evaluate(() => ({
  pos: window.__GZUCM__.camera.position.toArray(),
  dir: window.__GZUCM__.camera.getWorldDirection(window.__GZUCM__.camera.position.clone()).toArray(),
}));
await touch('touchStart', [[jcx, jcy, 1]]);
await touch('touchMove', [[jcx, jcy - 44, 1]]);
await page.waitForTimeout(150);
await touch('touchStart', [[jcx, jcy - 44, 1], [330, 430, 2]]); // 第二指落画布右侧
for (let i = 1; i <= 8; i++) {
  await touch('touchMove', [[jcx, jcy - 44, 1], [330 - i * 14, 430, 2]]);
  await page.waitForTimeout(40);
}
await page.waitForTimeout(400);
const both1 = await page.evaluate(() => ({
  pos: window.__GZUCM__.camera.position.toArray(),
  dir: window.__GZUCM__.camera.getWorldDirection(window.__GZUCM__.camera.position.clone()).toArray(),
  vec: window.__GZUCM__.modes.walk.getMoveVector(),
}));
await touch('touchEnd', []); // 双指同时抬起
await page.waitForTimeout(200);
const bothMoved = Math.hypot(both1.pos[0] - both0.pos[0], both1.pos[2] - both0.pos[2]);
const bothTurned = Math.hypot(both1.dir[0] - both0.dir[0], both1.dir[2] - both0.dir[2]);
const vecAfterBoth = await page.evaluate(() => window.__GZUCM__.modes.walk.getMoveVector());
check('双指同操：行走+转视角并行', bothMoved > 1 && bothTurned > 0.05 && both1.vec.moveZ > 0.8, `moved=${bothMoved.toFixed(2)}, turned=${bothTurned.toFixed(3)}`);
check('双指抬起后摇杆复位', vecAfterBoth.moveX === 0 && vecAfterBoth.moveZ === 0, JSON.stringify(vecAfterBoth));

// 6. 摇杆行走同样被建筑碰撞挡住（图书馆南墙，朝北满推）
const colInfo = await page.evaluate(() => {
  const g = window.__GZUCM__;
  const bnd = g.bounds['b-library'];
  const cx = (bnd.min[0] + bnd.max[0]) / 2;
  g.modes.walk.setPosition(cx, bnd.max[2] + 6);
  g.modes.walk.setOrientation(0, 0); // 朝 -Z（北）
  return { wallZ: bnd.max[2] };
});
await touch('touchStart', [[jcx, jcy, 1]]);
await touch('touchMove', [[jcx, jcy - 44, 1]]);
await page.waitForTimeout(1200);
await touch('touchEnd', []);
const posCol = await page.evaluate(() => window.__GZUCM__.modes.walk.getPosition().toArray());
check('摇杆行走被建筑挡住', posCol[2] >= colInfo.wallZ + 1.2 - 0.05, `z=${posCol[2].toFixed(2)}, 墙=${colInfo.wallZ.toFixed(2)}`);

// 7. 走近地标弹卡片：卡片挂右上，不压左下摇杆，可快速关闭
await page.evaluate(() => {
  const g = window.__GZUCM__;
  const bnd = g.bounds['b-museum'];
  g.modes.walk.setPosition(bnd.min[0] - 6, bnd.max[2] + 10); // 距博物馆 AABB <12m，下一帧触发
});
let approach = {};
for (let i = 0; i < 20; i++) {
  await page.waitForTimeout(300);
  approach = await page.evaluate(() => {
    const card = document.getElementById('landmark-card');
    const cr = card.getBoundingClientRect();
    const jr2 = document.getElementById('touch-joystick').getBoundingClientRect();
    const overlap = cr.left < jr2.right && jr2.left < cr.right && cr.top < jr2.bottom && jr2.top < cr.bottom;
    return {
      open: card.classList.contains('is-open'),
      title: card.querySelector('h2').textContent,
      overlap,
      cardBottom: cr.bottom,
      joyTop: jr2.top,
    };
  });
  if (approach.open) break;
}
check('走近地标弹卡片不压摇杆', approach.open && approach.title === '广东中医药博物馆' && !approach.overlap && approach.cardBottom < approach.joyTop, JSON.stringify(approach));
await page.screenshot({ path: path.join(here, 'debug', 'shot-mobile-walk-card.png') });
await page.evaluate(() => document.querySelector('#landmark-card .card-close').click());
await page.waitForTimeout(150);
const afterCardClose = await page.evaluate(() => ({
  closed: !document.getElementById('landmark-card').classList.contains('is-open'),
  hintVisible: window.__GZUCM__.hintbar.visible,
  hintText: window.__GZUCM__.hintbar.text,
}));
check('卡片可快速关闭', afterCardClose.closed, JSON.stringify(afterCardClose));
check('关卡后提示条恢复（V2-4）', afterCardClose.hintVisible && afterCardClose.hintText === '左下摇杆行走 · 右侧拖拽转视角', JSON.stringify(afterCardClose));

// 8. pointercancel：系统打断触点 → 摇杆立即复位
await touch('touchStart', [[jcx, jcy, 1]]);
await touch('touchMove', [[jcx, jcy - 44, 1]]);
await page.waitForTimeout(150);
await touch('touchCancel', []);
await page.waitForTimeout(150);
const vecCancel = await page.evaluate(() => window.__GZUCM__.modes.walk.getMoveVector());
check('pointercancel 摇杆复位', vecCancel.moveX === 0 && vecCancel.moveZ === 0, JSON.stringify(vecCancel));

// 9. 切回轨道：摇杆隐藏 + 向量归零 + body 状态类清除
await page.evaluate(() => document.querySelector('#topbar .tb-btn[data-mode="orbit"]').click());
await page.waitForTimeout(200);
const backOrbit = await page.evaluate(() => ({
  mode: window.__GZUCM__.modes.mode,
  display: getComputedStyle(document.getElementById('touch-joystick')).display,
  vec: window.__GZUCM__.modes.walk.getMoveVector(),
  bodyTouchClass: document.body.classList.contains('walk-touch'),
}));
check('切回轨道摇杆隐藏复位', backOrbit.mode === 'orbit' && backOrbit.display === 'none' && backOrbit.vec.moveX === 0 && backOrbit.vec.moveZ === 0 && !backOrbit.bodyTouchClass, JSON.stringify(backOrbit));

// 10. 回到全景同样清理（walk 中直接点回到全景）
await page.evaluate(() => document.querySelector('#topbar .tb-btn[data-mode="walk"]').click());
await page.waitForTimeout(200);
await page.evaluate(() => document.querySelector('#topbar .tb-btn[data-action="overview"]').click());
await page.waitForTimeout(300);
const overviewClean = await page.evaluate(() => ({
  mode: window.__GZUCM__.modes.mode,
  display: getComputedStyle(document.getElementById('touch-joystick')).display,
  vec: window.__GZUCM__.modes.walk.getMoveVector(),
}));
check('回到全景摇杆隐藏复位', overviewClean.mode === 'orbit' && overviewClean.display === 'none' && overviewClean.vec.moveX === 0 && overviewClean.vec.moveZ === 0, JSON.stringify(overviewClean));

// 11. 防穿透误触（V2-4）：在摇杆 DOM 上真实触控按下/拖动/释放，即使背后射线命中建筑也不得弹卡。
//     用 elementFromPoint 确认触点确实落在摇杆上（而不是画布），构造穿透场景。
await page.evaluate(() => {
  const g = window.__GZUCM__;
  g.cards.close();
  g.modes.setMode('orbit'); // 轨道 interactive=true 才有穿透弹卡风险
  g.touchControls.setMode('walk'); // 强制显示摇杆以构造坐标（测试专用）
});
await page.waitForTimeout(300);
const pierceSetup = await page.evaluate(() => {
  const g = window.__GZUCM__;
  const el = document.getElementById('touch-joystick');
  const jr = el.getBoundingClientRect();
  const sx = jr.left + jr.width / 2;
  const sy = jr.top + jr.height / 2;
  const topEl = document.elementFromPoint(sx, sy);
  const onJoystick = el.contains(topEl);
  // 扫描机位：找摇杆中心屏幕点背后确实是建筑的组合（穿透误触的前提）
  const bnd = g.bounds['b-dahuitang'];
  const cx = (bnd.min[0] + bnd.max[0]) / 2;
  const cz = (bnd.min[2] + bnd.max[2]) / 2;
  let hit = null;
  outer: for (const distance of [90, 120, 160, 220, 300]) {
    for (const polar of [1.45, 1.3, 1.1, 0.9]) {
      for (const azimuth of [Math.PI * 0.5, Math.PI * 0.2, Math.PI * 0.8, Math.PI * 1.2]) {
        g.modes.setOrbitView({ targetPosition: [cx, 8, cz], distance, azimuth, polar }, true);
        g.camera.updateMatrixWorld(true);
        const h = g.buildingHover.pickAt(sx, sy);
        if (h) { hit = h.name; break outer; }
      }
    }
  }
  return { sx, sy, onJoystick, hit, topTag: topEl?.id || topEl?.className || topEl?.tagName };
});
// 等轨道相机阻尼到位后确认背后命中建筑
await page.waitForTimeout(500);
const behindHit = await page.evaluate((pt) => {
  const hit = window.__GZUCM__.buildingHover.pickAt(pt.sx, pt.sy);
  return hit ? hit.name : null;
}, pierceSetup);
await page.evaluate(() => window.__GZUCM__.cards.close());
// 在摇杆 DOM 上按下→拖动→释放（背后命中建筑），卡片不得弹出
await touch('touchStart', [[pierceSetup.sx, pierceSetup.sy, 1]]);
await touch('touchMove', [[pierceSetup.sx + 20, pierceSetup.sy - 20, 1]]);
await page.waitForTimeout(200);
await touch('touchEnd', []);
await page.waitForTimeout(250);
const pierceState = await page.evaluate(() => ({
  cardOpen: document.getElementById('landmark-card').classList.contains('is-open'),
  mode: window.__GZUCM__.modes.mode,
}));
check('摇杆操作不穿透弹卡（V2-4）', pierceSetup.onJoystick && behindHit !== null && !pierceState.cardOpen, JSON.stringify({ setup: pierceSetup, behindHit, ...pierceState }));
// 恢复：隐藏摇杆
await page.evaluate(() => window.__GZUCM__.touchControls.setMode('orbit'));
// 顶部「第一人称→轨道」按钮真实触控点击：不得触发背景建筑/地标弹卡
await page.evaluate(() => window.__GZUCM__.cards.close());
const btnBox = await page.evaluate(() => {
  const r = document.querySelector('#topbar .tb-btn[data-mode="orbit"]').getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
});
await page.touchscreen.tap(btnBox.x, btnBox.y);
await page.waitForTimeout(300);
const btnTapState = await page.evaluate(() => ({
  mode: window.__GZUCM__.modes.mode,
  cardOpen: document.getElementById('landmark-card').classList.contains('is-open'),
}));
check('顶部按钮触控不误触弹卡（V2-4）', btnTapState.mode === 'orbit' && !btnTapState.cardOpen, JSON.stringify(btnTapState));

check('全程控制台零报错', errors.length === 0, errors.join(' | '));

await browser.close();
const failed = results.filter((r) => !r.ok);
const outDir = path.join(here, 'verify-report');
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, 'mobile-walk-report.json'), JSON.stringify({ url, results, errors }, null, 2));
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);