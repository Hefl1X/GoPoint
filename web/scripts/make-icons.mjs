// Утверждённый логотип «Доступная поездка»: точки по диагонали и пунктирная кривая.
// Запуск (один раз, файлы лежат в public/): node scripts/make-icons.mjs
// Рисует SVG браузером Playwright (уже стоит для e2e), новых зависимостей не нужно.
import { chromium } from '@playwright/test';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const out = (name) => fileURLToPath(new URL(`../public/${name}`, import.meta.url));

const ROUTE = `<path d="M24 76C24 24 76 76 76 24" fill="none" stroke="#ffffff" stroke-width="4.5" stroke-linecap="round" stroke-dasharray="5 7"/>
<circle cx="24" cy="76" r="7.5" fill="#ffffff"/>
<circle cx="76" cy="24" r="7.5" fill="#ffffff"/>`;

// Обычная иконка: скруглённый квадрат. Maskable и apple-touch: квадрат во всю площадь
// (система сама скругляет). Уменьшенный знак целиком внутри безопасного круга
// maskable радиусом 40 % стороны, включая обе точки.
const rounded = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" rx="26" fill="#0f6b5c"/>${ROUTE}</svg>`;
const square = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="#0f6b5c"/><g transform="translate(8 8) scale(.84)">${ROUTE}</g></svg>`;

writeFileSync(out('favicon.svg'), rounded + '\n');

const files = [
  ['icons/icon-192.png', rounded, 192],
  ['icons/icon-512.png', rounded, 512],
  ['icons/maskable-512.png', square, 512],
  ['icons/apple-touch-icon-180.png', square, 180],
  ['icons/favicon-32.png', rounded, 32],
];

const browser = await chromium.launch();
const page = await browser.newPage({ deviceScaleFactor: 1 });
for (const [name, svg, size] of files) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(
    `<html><body style="margin:0;background:transparent">${svg.replace('<svg ', `<svg width="${size}" height="${size}" `)}</body></html>`,
  );
  await page.screenshot({
    path: out(name),
    omitBackground: true,
    clip: { x: 0, y: 0, width: size, height: size },
  });
}
await browser.close();
console.log('Иконки записаны в public/');
