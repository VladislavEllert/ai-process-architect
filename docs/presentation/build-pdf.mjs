// Собирает presentation.pdf из index.html: node docs/presentation/build-pdf.mjs
// Короткая версия: node docs/presentation/build-pdf.mjs short.html short.pdf
// Playwright берётся из app/node_modules (cd app && npm ci).
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const require = createRequire(join(here, '../../app/package.json'));
const { chromium } = require('@playwright/test');

const [src = 'index.html', out = 'presentation.pdf'] = process.argv.slice(2);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
await page.goto(pathToFileURL(join(here, src)).href);
await page.evaluate(() => document.fonts.ready);
await page.waitForTimeout(500); // скриншоты из screens/ успевают подгрузиться
await page.emulateMedia({ media: 'print' });
await page.pdf({ path: join(here, out), width: '1920px', height: '1080px', printBackground: true });
await browser.close();
console.log(`${out} готов`);
