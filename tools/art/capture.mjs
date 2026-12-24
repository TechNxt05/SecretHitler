/** Photographs /studio while `pnpm dev` runs. node capture.mjs <folder> name=query@WxH ... */
import path from 'node:path';
import { chromium } from 'playwright-core';
import sharp from 'sharp';
const [out, ...jobs] = process.argv.slice(2);
const base = process.env.STUDIO_URL ?? 'http://localhost:3000/studio';
const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist'] });
try {
  await Promise.all(Array.from({ length: +(process.env.TABS ?? 1) }).map(async () => {
    for (let job; (job = jobs.shift()); ) {
      const [, name, query, w, h] = job.match(/^([\w-]+)=(.*)@(\d+)x(\d+)$/);
      const page = await browser.newPage({ viewport: { width: +w, height: +h } });
      page.on('pageerror', (e) => console.log(name, 'ERR', e.message.slice(0, 300)));
      try {
        await page.goto(`${base}?${query}`, { waitUntil: 'load' });
        await page.waitForFunction(() => document.documentElement.dataset.stageReady, null, { timeout: 45000 });
        await page.waitForTimeout(2500);
        const buf = query.includes('raw=1') ? await page.screenshot() : Buffer.from((await page.evaluate(() => document.querySelector('canvas').toDataURL('image/png'))).split(',')[1], 'base64');
        const info = await sharp(buf).webp({ quality: 78 }).toFile(path.join(out, `${name}.webp`));
        console.log(name, Math.round(info.size / 1024), 'KB');
      } catch (e) { console.log(name, 'FAILED', e.message.split('\n')[0]); }
      await page.close();
    }
  }));
} finally { await browser.close(); }
