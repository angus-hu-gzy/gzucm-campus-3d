// 叠图验证：把 layout.json / landmarks.json 画到 OSM 正射图上，输出 ortho-verify.png
// 用法: node scripts/_overlay.mjs [zoom]
import { createRequire } from 'node:module';
import fs from 'node:fs';
const require = createRequire(import.meta.url);
const layout = JSON.parse(fs.readFileSync('public/data/layout.json', 'utf8'));
const landmarks = JSON.parse(fs.readFileSync('public/data/landmarks.json', 'utf8'));
const b64 = fs.readFileSync('D:/产品经理/gzucm-reference/osm-ortho-17.png').toString('base64');
const Z = Number(process.argv[2] || 1);
const W = 1024 * Z, H = 720 * Z;

const svg = [];
const pts = (arr) => arr.map(([x, y]) => `${x * Z},${y * Z}`).join(' ');
// 轮廓
svg.push(`<polygon points="${pts(layout.campus.outlinePx)}" fill="rgba(46,160,67,0.10)" stroke="#1a7f37" stroke-width="${2.5 * Z}"/>`);
// 绿地
for (const g of layout.greenZones || []) svg.push(`<polygon points="${pts(g.pointsPx)}" fill="rgba(60,180,75,0.25)" stroke="#2e8b57" stroke-width="${1 * Z}"/>`);
// 水系
for (const w of layout.water || []) svg.push(`<polyline points="${pts(w.pointsPx)}" fill="none" stroke="rgba(21,101,192,0.75)" stroke-width="${w.widthPx * Z}" stroke-linecap="round" stroke-linejoin="round"/>`);
// 道路
for (const p of layout.paths || []) svg.push(`<polyline points="${pts(p.pointsPx)}" fill="none" stroke="rgba(230,81,0,0.55)" stroke-width="${p.widthPx * Z}" stroke-linecap="round" stroke-linejoin="round"/>`);
// 建筑（有 footprintPx 画真实多边形，否则旋转矩形）
for (const b of layout.buildings || []) {
  if (b.footprintPx) {
    svg.push(`<polygon points="${pts(b.footprintPx)}" fill="rgba(156,39,176,0.18)" stroke="#8e24aa" stroke-width="${1.5 * Z}"/>`);
  } else {
    const [cx, cy] = b.centerPx, [w, h] = b.sizePx;
    svg.push(`<g transform="translate(${cx * Z},${cy * Z}) rotate(${b.rotation || 0})"><rect x="${-w / 2 * Z}" y="${-h / 2 * Z}" width="${w * Z}" height="${h * Z}" fill="rgba(156,39,176,0.18)" stroke="#8e24aa" stroke-width="${1.5 * Z}"/></g>`);
  }
  svg.push(`<circle cx="${b.centerPx[0] * Z}" cy="${b.centerPx[1] * Z}" r="${2 * Z}" fill="#8e24aa"/>`);
}
// 地标
for (const lm of landmarks.landmarks || []) {
  const [x, y] = lm.positionPx;
  svg.push(`<circle cx="${x * Z}" cy="${y * Z}" r="${5 * Z}" fill="none" stroke="#d32f2f" stroke-width="${2 * Z}"/>`);
  svg.push(`<text x="${x * Z + 6 * Z}" y="${y * Z - 6 * Z}" font-size="${11 * Z}" font-family="sans-serif" font-weight="bold" fill="#d32f2f" stroke="#fff" stroke-width="${0.8 * Z}" paint-order="stroke">${lm.name}</text>`);
}
// 建筑 id 小字
for (const b of layout.buildings || []) {
  svg.push(`<text x="${b.centerPx[0] * Z}" y="${(b.centerPx[1] + 3) * Z}" font-size="${8 * Z}" font-family="sans-serif" fill="#4a148c" stroke="#fff" stroke-width="${0.6 * Z}" paint-order="stroke" text-anchor="middle">${b.label}</text>`);
}
const html = `<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0">
<div style="position:relative;width:${W}px;height:${H}px">
  <img src="data:image/png;base64,${b64}" style="position:absolute;left:0;top:0;width:${W}px;height:${H}px">
  <svg width="${W}" height="${H}" style="position:absolute;left:0;top:0">${svg.join('')}</svg>
</div></body></html>`;
fs.writeFileSync('scripts/_overlay.html', html);
const { chromium } = require('playwright-core');
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', args: ['--headless=new', '--disable-gpu'] });
const p = await b.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
await p.goto('file:///' + process.cwd().replace(/\\/g, '/') + '/scripts/_overlay.html');
await p.waitForTimeout(400);
await p.screenshot({ path: 'ortho-verify.png' });
await b.close();
console.log('ok ortho-verify.png', W, H);