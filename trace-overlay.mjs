import { createRequire } from 'node:module';
import path from 'node:path';
import fs from 'node:fs';

const require = createRequire(import.meta.url);
const here = decodeURIComponent(new URL('.', import.meta.url).pathname).replace(/^\/([A-Za-z]:)/, '$1').replace(/\/$/, '');
const refs = path.resolve(here, '..', 'gzucm-reference');
const mapFile = path.join(refs, 'dxc-2d-map.jpg');
const b64 = fs.readFileSync(mapFile).toString('base64');

// 唯一数据源：layout.json / landmarks.json
const layout = JSON.parse(fs.readFileSync(path.join(here, 'public', 'data', 'layout.json'), 'utf8'));
const landmarks = JSON.parse(fs.readFileSync(path.join(here, 'public', 'data', 'landmarks.json'), 'utf8'));

const { chromium } = require('playwright-core');
const browser = await chromium.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  args: ['--headless=new', '--disable-gpu'],
});
const page = await browser.newPage({ viewport: { width: 900, height: 644 }, deviceScaleFactor: 1 });

// 把像素坐标的矢量数据画到参考图上核对位置
const overlay = `
<div id="ov" style="position:absolute;left:0;top:0;width:900px;height:644px"></div>
<script>
const layout = ${JSON.stringify(layout)};
const landmarks = ${JSON.stringify(landmarks)};
const svg = document.createElementNS('http://www.w3.org/2000/svg','svg');
svg.setAttribute('width',900); svg.setAttribute('height',644);
svg.style.cssText='position:absolute;left:0;top:0';
const pts = arr => arr.map(p=>p.join(',')).join(' ');
const poly = (arr, fill, stroke) => { const el=document.createElementNS('http://www.w3.org/2000/svg','polygon'); el.setAttribute('points',pts(arr)); el.setAttribute('fill',fill); el.setAttribute('stroke',stroke||'none'); el.setAttribute('stroke-width','2'); svg.appendChild(el); };
poly(layout.campus.outlinePx,'rgba(68,120,90,.18)','#2f6f4a');
(layout.water.forEach(w=>{ const p=document.createElementNS('http://www.w3.org/2000/svg','polyline'); p.setAttribute('points',pts(w.pointsPx)); p.setAttribute('fill','none'); p.setAttribute('stroke','#1f7fd0'); p.setAttribute('stroke-width',w.widthPx); p.setAttribute('stroke-linecap','round'); p.setAttribute('stroke-linejoin','round'); p.setAttribute('opacity','.75'); svg.appendChild(p); }));
(layout.paths.forEach(w=>{ const p=document.createElementNS('http://www.w3.org/2000/svg','polyline'); p.setAttribute('points',pts(w.pointsPx)); p.setAttribute('fill','none'); p.setAttribute('stroke','#f2c200'); p.setAttribute('stroke-width',w.widthPx); p.setAttribute('stroke-linecap','round'); p.setAttribute('opacity','.85'); svg.appendChild(p); }));
(layout.buildings.forEach(b=>{ const [cx,cy]=b.centerPx,[w,h]=b.sizePx; const g=document.createElementNS('http://www.w3.org/2000/svg','rect'); g.setAttribute('x',cx-w/2); g.setAttribute('y',cy-h/2); g.setAttribute('width',w); g.setAttribute('height',h); g.setAttribute('fill','rgba(255,255,255,.42)'); g.setAttribute('stroke','#d0483a'); g.setAttribute('stroke-width','2'); g.setAttribute('transform','rotate('+(b.rotation||0)+' '+cx+' '+cy+')'); svg.appendChild(g); const t=document.createElementNS('http://www.w3.org/2000/svg','text'); t.setAttribute('x',cx); t.setAttribute('y',cy); t.setAttribute('font-size','11'); t.setAttribute('text-anchor','middle'); t.setAttribute('fill','#7a1f16'); t.textContent=b.label; svg.appendChild(t); }));
landmarks.landmarks.forEach(l=>{ const [cx,cy]=l.positionPx; const c=document.createElementNS('http://www.w3.org/2000/svg','circle'); c.setAttribute('cx',cx); c.setAttribute('cy',cy); c.setAttribute('r','7'); c.setAttribute('fill','#e04a3a'); c.setAttribute('stroke','#fff'); c.setAttribute('stroke-width','2'); svg.appendChild(c); const t=document.createElementNS('http://www.w3.org/2000/svg','text'); t.setAttribute('x',cx+10); t.setAttribute('y',cy-6); t.setAttribute('font-size','13'); t.setAttribute('font-weight','bold'); t.setAttribute('fill','#a51d10'); t.textContent=l.name; svg.appendChild(t); });
document.getElementById('ov').appendChild(svg);
</script>`;
const html = `<!doctype html><html><body style="margin:0">
<div style="position:relative;width:900px;height:644px">
<img src="data:image/jpeg;base64,${b64}" style="position:absolute;left:0;top:0;width:900px;height:644px">
${overlay}
</div></body></html>`;
fs.writeFileSync(path.join(here, '_trace-overlay.html'), html);
await page.goto('file:///' + path.join(here, '_trace-overlay.html').replace(/\\/g, '/'));
await page.waitForTimeout(600);
await page.screenshot({ path: path.join(here, 'trace-overlay.png') });
await browser.close();
fs.unlinkSync(path.join(here, '_trace-overlay.html'));
console.log('trace-overlay.png written');
