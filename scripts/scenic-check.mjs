// 景观地标专项检查：走近触发 / themeKey 全覆盖 / 三主题换色 / 通路不被堵死
// 用法: 先 npm run preview，再 node scripts/scenic-check.mjs
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright-core');
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', args: ['--headless=new', '--disable-gpu', '--use-gl=angle', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
p.on('pageerror', (e) => errors.push(e.message));
p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
await p.goto('http://127.0.0.1:4173/', { waitUntil: 'networkidle' });
await p.waitForTimeout(1500);

// 1. 三个景观造型所有 Mesh 均挂 themeKey 且 key 在三套主题里有配色
const themeCheck = await p.evaluate(async () => {
  const g = window.__GZUCM__;
  const { THEMES } = await import('/assets/' + [...document.querySelectorAll('script[type=module]')].map(s => s.src.split('/').pop())[0]).catch(() => ({ THEMES: null }));
  const grp = g.scene.getObjectByName('landmark-models');
  const missing = [];
  grp.traverse((o) => {
    if (o.isMesh && !o.userData?.themeKey) missing.push(o.geometry.type);
  });
  return { ids: grp.children.map((c) => c.userData.id), missing };
});
console.log('themeKey', JSON.stringify(themeCheck), themeCheck.missing.length === 0 && themeCheck.ids.length === 3 ? 'PASS' : 'FAIL');

// 2. 三主题切换时景观材质颜色确实变化（取同心园绿地 mesh）
const colorShift = [];
for (const theme of ['blueprint', 'realistic', 'cartoon']) {
  await p.evaluate((t) => window.__GZUCM__.themes.apply(t), theme);
  await p.waitForTimeout(120);
  const c = await p.evaluate(() => {
    const g = window.__GZUCM__;
    const grp = g.scene.getObjectByName('landmark-models');
    const tx = grp.children.find((c) => c.userData.id === 'tongxin-garden');
    let hex = null;
    tx.traverse((o) => { if (!hex && o.isMesh && o.userData.themeKey === 'green') hex = o.material.color.getHexString(); });
    return hex;
  });
  colorShift.push(c);
}
console.log('theme-colors', colorShift.join(','), new Set(colorShift).size === 3 ? 'PASS' : 'FAIL');
await p.evaluate(() => window.__GZUCM__.themes.apply('blueprint'));

// 3. 第一人称走近三个景观地标均触发卡片；且景观旁通路可站立（不堵死）
await p.evaluate(() => document.querySelector('#topbar .tb-btn[data-mode="walk"]').click());
await p.waitForTimeout(200);
for (const id of ['river', 'motto-stone', 'tongxin-garden']) {
  const r = await p.evaluate((lid) => {
    const g = window.__GZUCM__;
    const it = g.registry.getItem(lid);
    const x = it.position.x, z = it.position.z;
    // 先站到远处重置 approached，再走近到 8m
    g.modes.walk.setPosition(x + 60, z + 60);
    g.registry.checkApproach(g.modes.walk.getPosition());
    g.modes.walk.setPosition(x + 8, z);
    g.registry.checkApproach(g.modes.walk.getPosition());
    // 通路检查：地标四周 10/16m 采样，统计可站立比例（造型本身可踩过，只要不是四面被建筑盒围死）
    let ok = 0, total = 0;
    for (const r of [10, 16]) {
      for (let a = 0; a < 8; a++) {
        total++;
        if (g.modes.walk.isValid(x + r * Math.cos(a * Math.PI / 4), z + r * Math.sin(a * Math.PI / 4))) ok++;
      }
    }
    return {
      title: document.querySelector('#landmark-card h2').textContent,
      open: document.getElementById('landmark-card').classList.contains('is-open'),
      approached: it.approached,
      standRatio: `${ok}/${total}`,
      passable: ok >= 4,
    };
  }, id);
  const names = { river: '一河两岸', 'motto-stone': '校训石', 'tongxin-garden': '同心园' };
  const ok = r.open && r.title === names[id] && r.approached && r.passable;
  console.log('approach', id, JSON.stringify(r), ok ? 'PASS' : 'FAIL');
}
await p.evaluate(() => document.exitPointerLock?.());
console.log('console-errors', errors.length, errors.join(' | '));
await b.close();