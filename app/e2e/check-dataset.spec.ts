// Проверочный пакет организаторов 06.12: J001 и J002 через интерфейс; скриншоты — для слайда презентации.
import { test, expect, type Page } from '@playwright/test';
import { fileURLToPath } from 'node:url';

const jury = (id: string) => fileURLToPath(new URL(`../../fixtures/check-06-12/processes/${id}.json`, import.meta.url));
const screens = fileURLToPath(new URL('../../docs/presentation/screens/', import.meta.url));
test.use({ deviceScaleFactor: 2 });

const metric = (page: Page, cell: string, value: string) => expect(page.getByTestId(cell)).toHaveText(value);

async function load(page: Page, id: string) {
  await page.getByTestId('file-input').setInputFiles(jury(id));
  await expect(page.getByTestId('graph-canvas')).toBeVisible();
  const close = page.getByRole('button', { name: 'Закрыть уведомление' });
  if (await close.isVisible()) await close.click();
}
async function shot(page: Page, name: string) {
  const close = page.getByRole('button', { name: 'Закрыть уведомление' });
  if (await close.isVisible()) await close.click();
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: `${screens}${name}.png`, animations: 'disabled', clip: { x: 72, y: 0, width: 1280, height: 580 }, scale: 'device' });
}

test('проверочный пакет: J001 и J002 — KPI как в эталоне, рекомендации, To-Be', async ({ page }) => {
  const errors: string[] = [];
  page.on('dialog', (dialog) => dialog.accept());
  page.on('pageerror', (error) => errors.push(error.message));
  await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
  await page.goto('/');

  await load(page, 'J001');
  await expect(page.locator('.react-flow__edge')).toHaveCount(4);
  await metric(page, 'kpi-active', '54 мин');
  await metric(page, 'kpi-waiting', '136 мин');
  await metric(page, 'kpi-cycle', '190 мин');
  await metric(page, 'kpi-hours', '540,00 ч');
  await metric(page, 'kpi-cost', '729 000,00 ₽');
  await page.getByTestId('tab-analysis').click();
  await expect(page.getByTestId('analysis-verdict')).toBeVisible();
  await shot(page, '08-check-j001');
  await page.getByTestId('analysis-apply').click();
  await metric(page, 'cmp-active-to-be', '34,6 мин');
  await metric(page, 'cmp-waiting-to-be', '136 мин');
  await metric(page, 'cmp-cycle-to-be', '170,6 мин');
  await metric(page, 'cmp-cycle-as-is', '190 мин');

  await load(page, 'J002');
  await expect(page.locator('.react-flow__edge')).toHaveCount(2);
  await metric(page, 'kpi-active', '1,7 мин');
  await metric(page, 'kpi-waiting', '2,2 мин');
  await metric(page, 'kpi-cycle', '3,9 мин');
  await metric(page, 'kpi-hours', '14,17 ч');
  await metric(page, 'kpi-cost', '14 166,67 ₽');
  await page.getByTestId('tab-analysis').click();
  await expect(page.getByTestId('analysis-verdict')).toContainText('Менять процесс не нужно');
  await shot(page, '09-check-j002');
  expect(errors).toEqual([]);
});
