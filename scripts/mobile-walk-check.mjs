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

// 2. 切第一人称：摇杆可见 + 提示文案更新
await page.evaluate(() => document.querySelector('#topbar .tb-btn[data-mode="walk"]').click());
await page.waitForTimeout(300);
const walkState = await page.evaluate(() => {
  const g = window.__GZUCM__;
  const el = document.getElementById('touch-joystick');
  const r = el.getBoundingClientRect();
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
  };
});
check('第一人称摇杆可见（左下角）', walkState.mode === 'walk' && walkState.display === 'block' && walkState.visible && walkState.inScreen && walkState.rect.left < 100 && walkState.rect.top > 500, JSON.stringify(walkState));
check('触控提示文案更新', walkState.hintMode === 'walk' && walkState.hintText === '左下摇杆行走 · 右侧拖拽转视角', walkState.hintText);
check('移动端不请求指针锁定', !walkState.lock);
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
check('卡片可快速关闭', await page.evaluate(() => !document.getElementById('landmark-card').classList.contains('is-open')));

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

check('全程控制台零报错', errors.length === 0, errors.join(' | '));

await browser.close();
const failed = results.filter((r) => !r.ok);
const outDir = path.join(here, 'verify-report');
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, 'mobile-walk-report.json'), JSON.stringify({ url, results, errors }, null, 2));
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);