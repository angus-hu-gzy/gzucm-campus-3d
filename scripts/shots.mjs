import { createRequire } from 'node:module';
import path from 'node:path';
const require = createRequire(import.meta.url);
const here = decodeURIComponent(new URL('.', import.meta.url).pathname).replace(/^\/([A-Za-z]:)/, '$1').replace(/\/$/, '');
const { chromium } = require('playwright-core');
const browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', args: ['--headless=new','--disable-gpu'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
await page.goto('http://127.0.0.1:4173/', { waitUntil: 'networkidle' });
await page.waitForTimeout(1200);
// 1. 轨道模式下点列表某地标 → 等飞行 → 截近景
await page.locator('#landmark-list .list-item').nth(0).click();
await page.waitForTimeout(900);
await page.screenshot({ path: path.join(here, 'shot-flyto.png') });
// 2. 主题切写实
await page.locator('#topbar .tb-btn[data-theme="realistic"]').click();
await page.waitForTimeout(300);
await page.screenshot({ path: path.join(here, 'shot-realistic.png') });
// 3. 主题切卡通
await page.locator('#topbar .tb-btn[data-theme="cartoon"]').click();
await page.waitForTimeout(300);
await page.screenshot({ path: path.join(here, 'shot-cartoon.png') });
await browser.close();
