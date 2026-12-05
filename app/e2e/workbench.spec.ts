import { test, expect, type Page } from '@playwright/test';
import { mkdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const fixture = fileURLToPath(new URL('./fixtures/exhibit-loan.json', import.meta.url));
const publicFixture = (file: string) => fileURLToPath(new URL(`../../fixtures/Test data/${file}`, import.meta.url));
const screenshots = fileURLToPath(new URL('../test-results/screenshots/', import.meta.url));
const file = (name: string, value: unknown) => ({
  name,
  mimeType: 'application/json',
  buffer: Buffer.from(JSON.stringify(value)),
});
const tab = (page: Page, id: string) => page.getByTestId(`tab-${id}`).click();
const step = (page: Page, id: string) => page.getByTestId(`step-node-${id}`);
const assertMetric = (page: Page, cell: string, value: string) => expect(page.getByTestId(cell)).toHaveText(value);
const scenario = (process_id = 'MUSEUM-LOAN-01', step_overrides: unknown[] = []) => ({
  scenario_id: 'qa-upload', process_id, name: 'Проверочный сценарий', step_overrides,
});

async function load(page: Page, path = fixture) {
  await page.getByTestId('file-input').setInputFiles(path);
  await expect(page.getByTestId('graph-canvas')).toBeVisible();
  await closeNotice(page);
}
async function closeNotice(page: Page) {
  const close = page.getByRole('button', { name: 'Закрыть уведомление' });
  if (await close.isVisible()) await close.click();
}
async function compare(page: Page, cycle: string, cost: string) {
  await assertMetric(page, 'cmp-cycle-to-be', cycle);
  await assertMetric(page, 'cmp-cost-to-be', cost);
}
async function capture(page: Page, filename: string) {
  await closeNotice(page);
  await mkdir(screenshots, { recursive: true });
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: `${screenshots}${filename}.png`, animations: 'disabled' });
}

test('новый файл → As-Is → анализ → To-Be → пересчёт → сброс; два режима темы', async ({ page }) => {
  const errors: string[] = [];
  page.on('dialog', (dialog) => dialog.accept());
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (msg) => { if (msg.type() === 'error') errors.push(msg.text()); });
  await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
  await page.goto('/');
  await load(page);
  await expect(page.getByTestId('process-title')).toContainText('Выдача экспоната на выставку');
  await assertMetric(page, 'kpi-active', '65 мин');
  await assertMetric(page, 'kpi-waiting', '95 мин');
  await assertMetric(page, 'kpi-cycle', '160 мин');
  await assertMetric(page, 'kpi-hours', '650,00 ч');
  await assertMetric(page, 'kpi-cost', '585 000,00 ₽');
  await expect(page.locator('.react-flow__edge')).toHaveCount(3);
  await step(page, 'release').focus();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('inspector-step-name')).toHaveText('Согласование выдачи');
  await expect(step(page, 'release')).toHaveAttribute('aria-pressed', 'true');
  await capture(page, 'as-is-light');
  await page.getByTestId('theme-toggle').click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await capture(page, 'as-is-dark');

  const position = await step(page, 'release').locator('..').getAttribute('style');
  await tab(page, 'analysis');
  await expect(page.getByTestId('analysis-verdict')).toBeVisible();
  await page.getByTestId('analysis-decision-condition').click();
  await expect(page.getByTestId('decision-detail')).toContainText('OCR/LLM');
  await page.getByTestId('analysis-decision-release').click();
  await page.getByTestId('analysis-apply').click();
  await expect(step(page, 'release')).toHaveAttribute('aria-pressed', 'true');
  expect(await step(page, 'release').locator('..').getAttribute('style')).toBe(position);
  await expect(page.locator('.react-flow__edge')).toHaveCount(3);
  await assertMetric(page, 'cmp-active-to-be', '38 мин');
  await assertMetric(page, 'cmp-waiting-to-be', '95 мин');
  await compare(page, '133 мин', '342 000,00 ₽');
  await expect(page.getByTestId('tobe-compare')).toHaveAttribute('title', /гипотеза.*без учёта затрат на внедрение, не ROI/);
  await capture(page, 'to-be-dark');
  await page.getByTestId('theme-toggle').click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await capture(page, 'to-be-light');

  const editor = page.getByTestId('scenario-editor');
  await expect(editor.getByTestId('tech-select').locator('option')).toHaveCount(2);
  await editor.getByTestId('rationale-input').fill('Согласование остаётся за руководителем фонда.');
  await editor.getByTestId('waiting-mode').selectOption('value');
  await editor.getByTestId('waiting-value').fill('40');
  await expect(editor.locator('[data-error-path]')).toHaveCount(0);
  await editor.getByTestId('apply-step').click();
  await expect(editor.locator('[data-error-path$="/waiting_assumption"]')).toBeVisible();
  await expect(editor.getByTestId('waiting-assumption')).toHaveAttribute('aria-invalid', 'true');
  await compare(page, '133 мин', '342 000,00 ₽');
  await editor.getByTestId('waiting-assumption').fill('Два окна согласования вместо одного.');
  await compare(page, '113 мин', '342 000,00 ₽');
  await assertMetric(page, 'cmp-active-to-be', '38 мин');
  await page.getByTestId('context-volume').fill('300');
  await page.getByTestId('context-rate').fill('1200');
  await compare(page, '113 мин', '228 000,00 ₽');
  await assertMetric(page, 'cmp-cost-as-is', '390 000,00 ₽');

  await tab(page, 'as-is');
  await assertMetric(page, 'kpi-cycle', '160 мин');
  await assertMetric(page, 'kpi-cost', '585 000,00 ₽');
  await expect(page.getByTestId('inspector-step-name')).toHaveText('Согласование выдачи');
  await tab(page, 'to-be');
  await page.getByTestId('reset-scenario').click();
  await compare(page, '160 мин', '585 000,00 ₽');

  await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await expect(page.getByTestId('empty-state')).toBeVisible();
  expect(errors).toEqual([]);
});

test('некорректный процесс и сценарии не подменяют валидные KPI', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('file-input').setInputFiles({
    name: 'broken.json', mimeType: 'application/json', buffer: Buffer.from('{"name":\n'),
  });
  await expect(page.getByTestId('import-error')).toContainText(/JSON|строк/i);
  await load(page);
  await tab(page, 'analysis');
  await page.getByTestId('analysis-apply').click();
  await closeNotice(page);
  const input = page.getByTestId('scenario-file-input');
  await input.setInputFiles(file('foreign.json', scenario('OTHER')));
  await expect(page.getByTestId('scenario-alert')).toContainText('process_id');
  await compare(page, '133 мин', '342 000,00 ₽');
  await input.setInputFiles(file('unsafe.json', scenario('MUSEUM-LOAN-01', [
    { step_id: 'release', technology: 'rpa', rationale: 'Проверка запрета.' },
    { step_id: 'condition', technology: 'ocr_llm_human_review', rationale: 'Нет ручной проверки.' },
  ])));
  await expect(page.getByTestId('scenario-alert')).toContainText('manual_only');
  await expect(page.getByTestId('scenario-alert')).toContainText(/Правка \d+ → human_control/);
  await compare(page, '133 мин', '342 000,00 ₽');
  await closeNotice(page);
  await step(page, 'condition').click();
  await page.getByTestId('human-control').fill('');
  await page.getByTestId('apply-step').click();
  await expect(page.getByTestId('scenario-editor').locator('[data-error-path$="/human_control"]')).toBeVisible();
  await compare(page, '133 мин', '342 000,00 ₽');
  await page.getByTestId('human-control').fill('Хранитель сверяет извлечённое с актом.');
  await expect(page.getByTestId('scenario-editor').locator('[data-error-path]')).toHaveCount(0);
});

test('цель показывает четыре исхода, валидный план и нулевую ставку', async ({ page }) => {
  await page.goto('/');
  await load(page);
  await tab(page, 'goal');
  await page.getByTestId('goal-kind').selectOption('cycle_target_min');
  const goal = page.getByTestId('goal-value');
  const outcome = page.getByTestId('goal-outcome');
  await page.getByTestId('goal-level-result-cautious').click();
  await goal.fill('140');
  await expect(outcome).toContainText(/более смел/i);
  await expect(page.getByTestId('goal-apply')).toBeDisabled();
  await page.getByTestId('goal-switch-bolder').click();
  await expect(outcome).toContainText('Цель достижима');
  await expect(page.getByTestId('goal-levels').getByTestId(/^goal-level-result-/)).toHaveCount(3);
  await page.getByTestId('goal-apply').click();
  await compare(page, '136 мин', '369 000,00 ₽');
  await closeNotice(page);
  await tab(page, 'goal');
  await goal.fill('110');
  await expect(outcome).toContainText('Рекомендаций недостаточно');
  await goal.fill('90');
  await expect(outcome).toContainText('Цель за теоретической границей');
  await expect(page.getByTestId('goal-theoretical')).toContainText('105 мин');
  await expect(page.getByTestId('goal-top-waits')).toContainText('60 мин');
  await expect(page.getByTestId('goal-apply')).toBeDisabled();
  await tab(page, 'to-be');
  await page.getByTestId('context-rate').fill('0');
  await tab(page, 'goal');
  await page.getByTestId('goal-kind').selectOption('saving_rub');
  await goal.fill('10000');
  await expect(page.getByTestId('goal-zero-rate')).toBeVisible();
  await expect(page.getByTestId('goal-plan')).not.toContainText(/Infinity|∞/);
});

test('публичный сценарий импортируется и экспортируется; новый процесс не наследует сценарий', async ({ page }) => {
  page.on('dialog', (dialog) => dialog.accept());
  await page.goto('/');
  await load(page, publicFixture('processes/P001.json'));
  await tab(page, 'to-be');
  await page.getByTestId('scenario-file-input').setInputFiles(publicFixture('scenario_P001_to_be.json'));
  await compare(page, '248 мин', '840 000,00 ₽');
  await closeNotice(page);
  const result = page.waitForEvent('download');
  await page.getByTestId('export-scenario').click();
  const saved = await result;
  const path = await saved.path();
  expect(path).not.toBeNull();
  const exported = JSON.parse(await readFile(path!, 'utf8'));
  expect(exported.process_id).toBe('P001');
  await page.getByTestId('reset-scenario').click();
  await compare(page, '313 мин', '1 360 000,00 ₽');
  await page.getByTestId('scenario-file-input').setInputFiles(file('roundtrip.json', exported));
  await compare(page, '248 мин', '840 000,00 ₽');
  await load(page, publicFixture('processes/P003.json'));
  await assertMetric(page, 'kpi-cycle', '6,3 мин');
  await tab(page, 'analysis');
  await expect(page.getByTestId('analysis-verdict')).toContainText('Менять процесс не нужно');
  await page.getByTestId('analysis-keep').click();
  await assertMetric(page, 'cmp-cycle-to-be', '6,3 мин');
  await assertMetric(page, 'cmp-cycle-delta', '0 мин');
});

test('при 390 px инспектор под холстом, а таблица не расширяет страницу', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await load(page);
  const canvas = page.getByTestId('graph-canvas');
  const inspector = page.getByTestId('inspector');
  const rect = async () => ({ canvas: (await canvas.boundingBox())!, inspector: (await inspector.boundingBox())! });
  let boxes = await rect();
  expect(boxes.inspector.y).toBeGreaterThan(boxes.canvas.y + boxes.canvas.height);
  await step(page, 'condition').focus();
  await page.keyboard.press('Space');
  await expect(inspector).toContainText('Проверка акта состояния');
  await tab(page, 'to-be');
  boxes = await rect();
  expect(boxes.inspector.y).toBeGreaterThan(boxes.canvas.y + boxes.canvas.height);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(391);
  await expect(page.getByTestId('tobe-compare')).toBeVisible();
});
test('запоздавшее чтение сценария не меняет новый процесс', async ({ page }) => {
  await page.addInitScript(() => {
    const original = File.prototype.text;
    Object.defineProperty(File.prototype, 'text', {
      value: function (this: File) {
        if (this.name !== 'lagged-scenario.json') return original.call(this);
        let release: () => void = () => {};
        const gate = new Promise<void>((resolve) => { release = resolve; });
        const done = gate.then(() => original.call(this));
        Object.assign(window, { finishScenarioRead: () => { release(); return done; } });
        return done;
      },
      configurable: true,
    });
  });
  await page.goto('/');
  await load(page, publicFixture('processes/P001.json'));
  await tab(page, 'to-be');
  const bytes = await readFile(publicFixture('scenario_P001_to_be.json'));
  await page.getByTestId('scenario-file-input').setInputFiles({
    name: 'lagged-scenario.json', mimeType: 'application/json', buffer: bytes,
  });
  await expect.poll(() => page.evaluate(() => 'finishScenarioRead' in window)).toBe(true);
  await load(page);
  await tab(page, 'analysis');
  await page.getByTestId('analysis-apply').click();
  await expect(page.getByTestId('toast')).toContainText('Рекомендации применены');
  await page.evaluate(async () => {
    await (window as unknown as { finishScenarioRead: () => Promise<string> }).finishScenarioRead();
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  });
  // The stale import finishes silently and does not overwrite the newer toast.
  await expect(page.getByTestId('toast')).toContainText('Рекомендации применены');
  await expect(page.getByTestId('toast')).not.toContainText('Импорт сценария отменён');
  await expect(page.getByTestId('tab-to-be')).toHaveAttribute('aria-selected', 'true');
  await compare(page, '133 мин', '342 000,00 ₽');
});
test('связи 3→4→5→6 не теряются при переносе ряда на узком холсте', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
  await page.goto('/');
  await load(page, publicFixture('processes/P001.json'));
  for (const layer of ['as-is', 'to-be']) {
    await tab(page, layer);
    const paths = page.locator('.react-flow__edge-path');
    await expect(paths).toHaveCount(5);
    expect(await paths.evaluateAll((elements) => elements.every((p) => {
      const path = p as SVGPathElement;
      return path.getTotalLength() > 0 && getComputedStyle(path).stroke !== 'none';
    }))).toBe(true);
    await expect.poll(() => page.getByTestId('graph-canvas').evaluate((canvas) => {
      const area = canvas.getBoundingClientRect();
      return [...canvas.querySelectorAll('.step-node')].every((node) => {
        const bounds = node.getBoundingClientRect();
        return bounds.width > 0 && bounds.left >= area.left - 1 && bounds.right <= area.right + 1
          && bounds.top >= area.top - 1 && bounds.bottom <= area.bottom + 1;
      });
    })).toBe(true);
  }
});

test('произвольные валидные ID не склеивают две разные связи', async ({ page }) => {
  const ids = ['a->b', 'c', 'a', 'b->c', 'этап "5"'];
  const process = {
    process_id: 'edge-id', name: 'Этапы с разделителями в ID', monthly_volume: 1, hourly_cost_rub: 900,
    steps: ids.map((step_id, index) => ({
      step_id, name: `Этап ${index + 1}`, role: 'Редактор', action_type: 'approval',
      processing_min: 1, waiting_min: 0, automation_policy: 'manual_only',
      next_steps: index < ids.length - 1 ? [ids[index + 1]] : [],
    })),
  };
  await page.goto('/');
  await page.getByTestId('file-input').setInputFiles(file('edge-ids.json', process));
  await expect(page.getByTestId('kpi-cycle')).toHaveText('5 мин');
  const edges = page.locator('.react-flow__edge');
  await expect(edges).toHaveCount(4);
  expect(await edges.evaluateAll((els) => new Set(els.map((el) => el.getAttribute('data-id'))).size)).toBe(4);
  await step(page, 'этап "5"').focus();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('inspector-step-name')).toHaveText('Этап 5');
});
test('масштаб шрифта ×1,19 действует на оболочку, KPI и узлы', async ({ page }) => {
  await page.goto('/');
  await load(page);
  const measure = (selector: string) => page.locator(selector).first().evaluate(
    (element) => Number.parseFloat(getComputedStyle(element).fontSize),
  );
  expect(await measure('body')).toBeCloseTo(13 * 1.19, 1);
  expect(await measure('.metric-value')).toBeCloseTo(19 * 1.19, 1);
  expect(await measure('.node-name')).toBeCloseTo(13 * 1.19, 1);
});
test('ошибка ввода показывается у поля: без баннера, путей и кодов', async ({ page }) => {
  await page.goto('/');
  await load(page);
  await tab(page, 'to-be');
  await page.getByTestId('context-volume').fill('300г');
  await page.getByTestId('context-rate').fill('1100п');
  const errors = page.getByTestId('context-issues');
  await expect(errors).toContainText('Заявок в месяц: укажите целое число');
  await expect(errors).toContainText('Ставка: введите число');
  await expect(errors).not.toContainText(/\/|comparison_context|input\./);
  await expect(page.getByTestId('context-volume')).toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByTestId('scenario-alert')).toHaveCount(0);
  await assertMetric(page, 'cmp-cost-to-be', '585 000,00 ₽');
  await page.getByTestId('context-volume').fill('300');
  await page.getByTestId('context-rate').fill('1100');
  await expect(page.getByTestId('context-issues')).toHaveCount(0);
});

test('битый файл процесса при активном процессе сохраняет работу', async ({ page }) => {
  await page.goto('/');
  await load(page);
  await tab(page, 'analysis');
  await page.getByTestId('analysis-decision-release').click();
  await page.getByTestId('analysis-apply').click();
  await expect(page.getByTestId('tab-to-be')).toHaveAttribute('aria-selected', 'true');
  const editor = page.getByTestId('scenario-editor');
  await editor.getByTestId('rationale-input').fill('Черновик правки этапа.');

  // A real unsaved draft: the value is invalid, so it is shown in the editor
  // but never committed to the scenario.
  await editor.getByTestId('waiting-mode').selectOption('value');
  await editor.getByTestId('waiting-value').fill('abc');
  await expect(editor.locator('[data-error-path$="/waiting_min"]')).toBeVisible();
  await compare(page, '133 мин', '342 000,00 ₽');

  await page.getByTestId('file-input').setInputFiles({
    name: 'broken.json', mimeType: 'application/json', buffer: Buffer.from('{"name":\n'),
  });

  await expect(page.getByTestId('process-import-error')).toContainText(/JSON|строк/i);
  await expect(page.getByTestId('process-title')).toContainText('Выдача экспоната');
  await expect(page.getByTestId('tab-to-be')).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByTestId('inspector').getByRole('heading', { name: 'Согласование выдачи' })).toBeVisible();
  await expect(editor.getByTestId('rationale-input')).toHaveValue('Черновик правки этапа.');
  await expect(editor.getByTestId('waiting-mode')).toHaveValue('value');
  await expect(editor.getByTestId('waiting-value')).toHaveValue('abc');
  await expect(editor.locator('[data-error-path$="/waiting_min"]')).toBeVisible();
  await compare(page, '133 мин', '342 000,00 ₽');
});

test('отказ File.text не сбрасывает активный процесс', async ({ page }) => {
  await page.addInitScript(() => {
    const original = File.prototype.text;
    Object.defineProperty(File.prototype, 'text', {
      value: function (this: File) {
        if (this.name !== 'unreadable.json') return original.call(this);
        return Promise.reject(new Error('read failed'));
      },
      configurable: true,
    });
  });
  await page.goto('/');
  await load(page);
  await tab(page, 'analysis');
  await page.getByTestId('analysis-decision-release').click();
  await page.getByTestId('analysis-apply').click();
  await expect(page.getByTestId('tab-to-be')).toHaveAttribute('aria-selected', 'true');

  await page.getByTestId('file-input').setInputFiles({
    name: 'unreadable.json', mimeType: 'application/json', buffer: Buffer.from('{}'),
  });

  await expect(page.getByTestId('process-import-error')).toContainText('Не удалось прочитать файл');
  await expect(page.getByTestId('process-title')).toContainText('Выдача экспоната');
  await expect(page.getByTestId('tab-to-be')).toHaveAttribute('aria-selected', 'true');
  await compare(page, '133 мин', '342 000,00 ₽');
});

test('более новый битый выбор отменяет старое чтение процесса', async ({ page }) => {
  await page.addInitScript(() => {
    const original = File.prototype.text;
    Object.defineProperty(File.prototype, 'text', {
      value: function (this: File) {
        if (this.name !== 'lagged-process.json') return original.call(this);
        let release: () => void = () => {};
        const gate = new Promise<void>((resolve) => { release = resolve; });
        const done = gate.then(() => original.call(this));
        Object.assign(window, { finishProcessRead: () => { release(); return done; } });
        return done;
      },
      configurable: true,
    });
  });
  await page.goto('/');
  await load(page);
  const bytes = await readFile(publicFixture('processes/P001.json'));
  await page.getByTestId('file-input').setInputFiles({
    name: 'lagged-process.json', mimeType: 'application/json', buffer: bytes,
  });
  await expect.poll(() => page.evaluate(() => 'finishProcessRead' in window)).toBe(true);

  await page.getByTestId('file-input').setInputFiles({
    name: 'broken.json', mimeType: 'application/json', buffer: Buffer.from('{'),
  });
  await expect(page.getByTestId('process-import-error')).toContainText(/JSON|строк/i);

  await page.evaluate(async () => {
    await (window as unknown as { finishProcessRead: () => Promise<string> }).finishProcessRead();
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  });
  await expect(page.getByTestId('process-title')).toContainText('Выдача экспоната');
  await expect(page.getByTestId('process-import-error')).toContainText(/JSON|строк/i);
  await assertMetric(page, 'kpi-cycle', '160 мин');
});

test('рекомендации сохраняют условия сравнения и подтверждают замену правок', async ({ page }) => {
  await page.goto('/');
  await load(page);
  const dialogs: string[] = [];
  let acceptDialog = false;
  page.on('dialog', async (dialog) => {
    dialogs.push(dialog.message());
    if (acceptDialog) await dialog.accept();
    else await dialog.dismiss();
  });

  await tab(page, 'to-be');
  await page.getByTestId('context-rate').fill('0');
  await assertMetric(page, 'cmp-cost-to-be', '0,00 ₽');

  await tab(page, 'analysis');
  await page.getByTestId('analysis-apply').click();
  await expect(page.getByTestId('context-rate')).toHaveValue('0');
  await assertMetric(page, 'cmp-cost-to-be', '0,00 ₽');
  expect(dialogs).toEqual([]);

  // The same overrides must not ask again.
  await tab(page, 'analysis');
  await page.getByTestId('analysis-apply').click();
  expect(dialogs).toEqual([]);

  await tab(page, 'to-be');
  await step(page, 'release').click();
  const editor = page.getByTestId('scenario-editor');
  await editor.getByTestId('waiting-mode').selectOption('value');
  await editor.getByTestId('waiting-value').fill('40');
  await editor.getByTestId('waiting-assumption').fill('Два окна согласования вместо одного.');
  await compare(page, '113 мин', '0,00 ₽');

  // Recommendations never touch waiting, so the user's waiting assumption survives without a prompt.
  await tab(page, 'analysis');
  await page.getByTestId('analysis-apply').click();
  expect(dialogs).toEqual([]);
  await tab(page, 'to-be');
  await compare(page, '113 мин', '0,00 ₽');

  await step(page, 'request').click();
  await editor.getByTestId('processing-mode').selectOption('value');
  await editor.getByTestId('processing-value').fill('15');
  await editor.getByTestId('processing-assumption').fill('Часть полей по-прежнему вводится вручную.');
  await compare(page, '120 мин', '0,00 ₽');

  acceptDialog = false;
  await tab(page, 'analysis');
  await page.getByTestId('analysis-apply').click();
  expect(dialogs).toHaveLength(1);
  await expect(page.getByTestId('tab-analysis')).toHaveAttribute('aria-selected', 'true');
  await tab(page, 'to-be');
  await expect(page.getByTestId('context-rate')).toHaveValue('0');
  await compare(page, '120 мин', '0,00 ₽');

  acceptDialog = true;
  await tab(page, 'analysis');
  await page.getByTestId('analysis-apply').click();
  expect(dialogs).toHaveLength(2);
  await expect(page.getByTestId('context-rate')).toHaveValue('0');
  await compare(page, '113 мин', '0,00 ₽');
});

test('общий сброс спрашивает подтверждение при изменённом контексте', async ({ page }) => {
  await page.goto('/');
  await load(page);
  const dialogs: string[] = [];
  let acceptDialog = false;
  page.on('dialog', async (dialog) => {
    dialogs.push(dialog.message());
    if (acceptDialog) await dialog.accept();
    else await dialog.dismiss();
  });

  await tab(page, 'to-be');
  await page.getByTestId('context-rate').fill('1200');
  await assertMetric(page, 'cmp-cost-to-be', '780 000,00 ₽');

  await page.getByTestId('reset-scenario').click();
  expect(dialogs).toHaveLength(1);
  await expect(page.getByTestId('context-rate')).toHaveValue('1200');
  await assertMetric(page, 'cmp-cost-to-be', '780 000,00 ₽');

  acceptDialog = true;
  await page.getByTestId('reset-scenario').click();
  expect(dialogs).toHaveLength(2);
  await expect(page.getByTestId('context-rate')).toHaveValue('900');
  await assertMetric(page, 'cmp-cost-to-be', '585 000,00 ₽');
});

test('Оставить как есть сохраняет условия сравнения и подтверждает удаление правок', async ({ page }) => {
  await page.goto('/');
  await load(page);
  const dialogs: string[] = [];
  let acceptDialog = false;
  page.on('dialog', async (dialog) => {
    dialogs.push(dialog.message());
    if (acceptDialog) await dialog.accept();
    else await dialog.dismiss();
  });

  await tab(page, 'to-be');
  await page.getByTestId('context-rate').fill('0');
  await tab(page, 'analysis');
  await page.getByTestId('analysis-keep').click();
  await expect(page.getByTestId('context-rate')).toHaveValue('0');
  await assertMetric(page, 'cmp-cost-to-be', '0,00 ₽');
  expect(dialogs).toEqual([]);

  // Recommendations create saved step edits; keeping as is must confirm their removal.
  await tab(page, 'analysis');
  await page.getByTestId('analysis-apply').click();
  await expect(page.getByTestId('tab-to-be')).toHaveAttribute('aria-selected', 'true');
  await tab(page, 'analysis');

  acceptDialog = false;
  await page.getByTestId('analysis-keep').click();
  expect(dialogs).toHaveLength(1);
  await expect(page.getByTestId('tab-analysis')).toHaveAttribute('aria-selected', 'true');
  await tab(page, 'to-be');
  await expect(page.getByTestId('context-rate')).toHaveValue('0');
  await compare(page, '133 мин', '0,00 ₽');

  acceptDialog = true;
  await tab(page, 'analysis');
  await page.getByTestId('analysis-keep').click();
  expect(dialogs).toHaveLength(2);
  await expect(page.getByTestId('context-rate')).toHaveValue('0');
  await assertMetric(page, 'cmp-active-to-be', '65 мин');
  await compare(page, '160 мин', '0,00 ₽');
});

/** Rebuild the JSON with every object's keys in reverse order (arrays keep order). */
function reverseObjectKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(reverseObjectKeys);
  if (value && typeof value === 'object') {
    const source = value as Record<string, unknown>;
    return Object.fromEntries(Object.keys(source).reverse().map((key) => [key, reverseObjectKeys(source[key])]));
  }
  return value;
}

test('«К примерам» сохраняет вкладку, этап и черновик; возврат ставит фокус на триггер', async ({ page }) => {
  await page.goto('/');
  await load(page);
  await tab(page, 'to-be');
  await step(page, 'release').click();
  const editor = page.getByTestId('scenario-editor');
  // Start changing the step first: rationale appears once the editor is touched.
  await editor.getByTestId('waiting-mode').selectOption('value');
  await editor.getByTestId('rationale-input').fill('Черновик до перехода к примерам.');
  await editor.getByTestId('waiting-value').fill('abc');
  await expect(editor.locator('[data-error-path$="/waiting_min"]')).toBeVisible();

  await page.getByTestId('show-samples').click();
  await expect(page.getByTestId('empty-state')).toBeVisible();
  await expect(page.getByTestId('empty-heading')).toBeFocused();
  await expect(page.getByTestId('continue-process')).toBeVisible();
  // The examples screen has its own actions: no workbench tabs or duplicate trigger.
  await expect(page.getByRole('tablist')).toHaveCount(0);
  await expect(page.getByTestId('show-samples')).toHaveCount(0);
  await expect(page.getByTestId('toast')).toHaveCount(0);
  // The workbench is hidden, not unmounted.
  await expect(page.getByTestId('scenario-editor')).toBeHidden();

  await page.getByTestId('continue-process').click();
  await expect(page.getByTestId('tab-to-be')).toHaveAttribute('aria-selected', 'true');
  await expect(step(page, 'release')).toHaveAttribute('aria-pressed', 'true');
  await expect(editor.getByTestId('rationale-input')).toHaveValue('Черновик до перехода к примерам.');
  await expect(editor.getByTestId('waiting-value')).toHaveValue('abc');
  await expect(editor.locator('[data-error-path$="/waiting_min"]')).toBeVisible();
  await expect(page.getByTestId('show-samples')).toBeFocused();

  // The first screen keeps its original behaviour.
  await page.reload();
  await expect(page.getByTestId('empty-state')).toBeVisible();
  await expect(page.getByTestId('continue-process')).toHaveCount(0);
});

test('тот же процесс не сбрасывает работу, другой подтверждает замену', async ({ page }) => {
  await page.goto('/');
  await load(page);
  const dialogs: string[] = [];
  let acceptDialog = false;
  page.on('dialog', async (dialog) => {
    dialogs.push(dialog.message());
    if (acceptDialog) await dialog.accept();
    else await dialog.dismiss();
  });

  await tab(page, 'to-be');
  await page.getByTestId('context-rate').fill('1200');
  await assertMetric(page, 'cmp-cost-to-be', '780 000,00 ₽');

  // Same snapshot, different object key order: no reset, no confirmation.
  const source = JSON.parse(await readFile(fixture, 'utf8')) as unknown;
  await page.getByTestId('file-input').setInputFiles(file('same-reordered.json', reverseObjectKeys(source)));
  await expect(page.getByTestId('toast')).toContainText('Этот процесс уже открыт');
  expect(dialogs).toEqual([]);
  await expect(page.getByTestId('tab-to-be')).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByTestId('context-rate')).toHaveValue('1200');

  // An invalid local draft counts as unsaved work even though it is not in the scenario.
  await step(page, 'release').click();
  const editor = page.getByTestId('scenario-editor');
  await editor.getByTestId('waiting-mode').selectOption('value');
  await editor.getByTestId('waiting-value').fill('abc');
  await expect(editor.locator('[data-error-path$="/waiting_min"]')).toBeVisible();

  await page.getByTestId('file-input').setInputFiles(publicFixture('processes/P001.json'));
  await expect.poll(() => dialogs.length).toBe(1);
  await expect(page.getByTestId('toast')).toContainText('Текущий процесс сохранён.');
  await expect(page.getByTestId('process-title')).toContainText('Выдача экспоната');
  await expect(page.getByTestId('tab-to-be')).toHaveAttribute('aria-selected', 'true');
  await expect(editor.getByTestId('waiting-value')).toHaveValue('abc');
  await expect(page.getByTestId('context-rate')).toHaveValue('1200');
  await compare(page, '160 мин', '780 000,00 ₽');

  acceptDialog = true;
  await page.getByTestId('file-input').setInputFiles(publicFixture('processes/P001.json'));
  await expect.poll(() => dialogs.length).toBe(2);
  await expect(page.getByTestId('process-title')).toContainText('Обработка корпоративной заявки');
  await expect(page.getByTestId('tab-as-is')).toHaveAttribute('aria-selected', 'true');
});

test('невалидная ставка контекста удерживает замену процесса', async ({ page }) => {
  await page.addInitScript(() => {
    const original = File.prototype.text;
    Object.defineProperty(File.prototype, 'text', {
      value: function (this: File) {
        if (this.name !== 'lagged-context.json') return original.call(this);
        let release: () => void = () => {};
        const gate = new Promise<void>((resolve) => { release = resolve; });
        const done = gate.then(() => original.call(this));
        Object.assign(window, { finishProcessRead: () => { release(); return done; } });
        return done;
      },
      configurable: true,
    });
  });
  await page.goto('/');
  await load(page);
  await tab(page, 'to-be');
  await step(page, 'release').click();
  await page.getByTestId('context-rate').fill('abc');
  await expect(page.getByTestId('context-issues')).toContainText('Ставка: введите число');
  await expect(page.getByTestId('context-rate')).toHaveAttribute('aria-invalid', 'true');

  const bytes = await readFile(publicFixture('processes/P001.json'));
  await page.getByTestId('file-input').setInputFiles({
    name: 'lagged-context.json', mimeType: 'application/json', buffer: bytes,
  });
  await expect.poll(() => page.evaluate(() => 'finishProcessRead' in window)).toBe(true);

  const dialogs: string[] = [];
  page.on('dialog', async (dialog) => {
    dialogs.push(dialog.message());
    await dialog.dismiss();
  });
  await page.evaluate(async () => {
    await (window as unknown as { finishProcessRead: () => Promise<string> }).finishProcessRead();
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  });

  // An invalid context field is unsaved work even with an empty saved scenario.
  await expect.poll(() => dialogs.length).toBe(1);
  await expect(page.getByTestId('process-title')).toContainText('Выдача экспоната');
  await expect(page.getByTestId('tab-to-be')).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByTestId('context-rate')).toHaveValue('abc');
  await expect(page.getByTestId('context-issues')).toContainText('Ставка: введите число');
  await expect(step(page, 'release')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('inspector').getByRole('heading', { name: 'Согласование выдачи' })).toBeVisible();
  await compare(page, '160 мин', '585 000,00 ₽');
});

test('невалидный черновик этапа без контекста удерживает замену процесса', async ({ page }) => {
  await page.goto('/');
  await load(page);
  await tab(page, 'to-be');
  await step(page, 'release').click();
  const editor = page.getByTestId('scenario-editor');
  await editor.getByTestId('waiting-mode').selectOption('value');
  await editor.getByTestId('waiting-value').fill('abc');
  await expect(editor.locator('[data-error-path$="/waiting_min"]')).toBeVisible();
  await expect(page.getByTestId('context-rate')).toHaveValue('900');

  const dialogs: string[] = [];
  page.on('dialog', async (dialog) => {
    dialogs.push(dialog.message());
    await dialog.dismiss();
  });
  await page.getByTestId('file-input').setInputFiles(publicFixture('processes/P001.json'));
  await expect.poll(() => dialogs.length).toBe(1);
  await expect(page.getByTestId('process-title')).toContainText('Выдача экспоната');
  await expect(page.getByTestId('tab-to-be')).toHaveAttribute('aria-selected', 'true');
  await expect(editor.getByTestId('waiting-value')).toHaveValue('abc');
  await expect(editor.locator('[data-error-path$="/waiting_min"]')).toBeVisible();
  await expect(page.getByTestId('context-rate')).toHaveValue('900');
  await compare(page, '160 мин', '585 000,00 ₽');
});

test('позднее чтение процесса спрашивает по актуальному сценарию', async ({ page }) => {
  await page.addInitScript(() => {
    const original = File.prototype.text;
    Object.defineProperty(File.prototype, 'text', {
      value: function (this: File) {
        if (this.name !== 'lagged-process.json') return original.call(this);
        let release: () => void = () => {};
        const gate = new Promise<void>((resolve) => { release = resolve; });
        const done = gate.then(() => original.call(this));
        Object.assign(window, { finishProcessRead: () => { release(); return done; } });
        return done;
      },
      configurable: true,
    });
  });
  await page.goto('/');
  await load(page);
  const bytes = await readFile(publicFixture('processes/P001.json'));
  await page.getByTestId('file-input').setInputFiles({
    name: 'lagged-process.json', mimeType: 'application/json', buffer: bytes,
  });
  await expect.poll(() => page.evaluate(() => 'finishProcessRead' in window)).toBe(true);

  // The scenario changes while the file is still being read.
  await tab(page, 'analysis');
  await page.getByTestId('analysis-apply').click();
  await expect(page.getByTestId('tab-to-be')).toHaveAttribute('aria-selected', 'true');

  const dialogs: string[] = [];
  page.on('dialog', async (dialog) => {
    dialogs.push(dialog.message());
    await dialog.dismiss();
  });
  await page.evaluate(async () => {
    await (window as unknown as { finishProcessRead: () => Promise<string> }).finishProcessRead();
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  });
  await expect.poll(() => dialogs.length).toBe(1);
  await expect(page.getByTestId('process-title')).toContainText('Выдача экспоната');
  await expect(page.getByTestId('tab-to-be')).toHaveAttribute('aria-selected', 'true');
  await compare(page, '133 мин', '342 000,00 ₽');
});

test('правая панель To-Be вровень со схемой, без прокрутки и ползунков в полях', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 720 });
  await page.goto('/');
  await load(page);
  await tab(page, 'analysis');
  await page.getByTestId('analysis-apply').click();
  await closeNotice(page);
  await step(page, 'request').click();

  const inspector = page.getByTestId('inspector');
  const body = inspector.locator('.inspector-body');
  await expect(inspector.getByRole('heading', { name: 'Регистрация запроса' })).toBeVisible();
  const panel = (await inspector.boundingBox())!;
  const canvas = (await page.locator('.canvas-panel').boundingBox())!;
  expect(panel.y).toBeCloseTo(canvas.y, 0);
  expect(panel.y + panel.height).toBeCloseTo(canvas.y + canvas.height, 0);

  // Fields grow with their text: no scrollbar inside a field, only the panel scrolls.
  const fields = body.locator('textarea');
  expect(await fields.count()).toBeGreaterThan(0);
  expect(await fields.evaluateAll((els) => els.every((el) => el.scrollHeight <= el.clientHeight + 1))).toBe(true);
  expect(await fields.evaluateAll((els) => els.every((el) => getComputedStyle(el).resize === 'none'))).toBe(true);
  // No inner scroll: the panel is sized to its tallest step, the whole editor is visible.
  expect(await body.evaluate((element) => element.scrollHeight <= element.clientHeight + 1)).toBe(true);

  // The last control is reachable and Tab can leave the panel (no focus trap).
  const apply = body.getByTestId('apply-step');
  await apply.scrollIntoViewIfNeeded();
  await expect(apply).toBeInViewport();
  await apply.focus();
  await expect(apply).toBeFocused();
  await page.keyboard.press('Tab');
  expect(await page.evaluate(() => Boolean(document.activeElement?.closest('[data-testid="inspector"]')))).toBe(false);
});

test('переключение этапов не двигает схему и не меняет высоту панели', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await load(page);
  for (const name of ['as-is', 'to-be'] as const) {
    await tab(page, name);
    // The panel is sized once to its tallest step, right after the tab opens.
    await expect(page.getByTestId('inspector')).toHaveAttribute('style', /min-height/);
    const tops = new Set<number>();
    const heights = new Set<number>();
    for (const id of ['request', 'condition', 'release', 'notice']) {
      await step(page, id).click();
      // Page coordinates: a click may scroll the node into view.
      tops.add(await page.locator('.react-flow__node').first().evaluate((el) => Math.round(el.getBoundingClientRect().top + window.scrollY)));
      heights.add(Math.round((await page.getByTestId('inspector').boundingBox())!.height));
    }
    expect(tops.size, `${name}: схема сдвигалась`).toBe(1);
    expect(heights.size, `${name}: панель меняла высоту`).toBe(1);
  }
});

test('длинная роль не раздувает шапку панели', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 720 });
  const source = JSON.parse(await readFile(fixture, 'utf8')) as {
    steps: Array<Record<string, unknown>>;
  };
  const longRole = 'Руководитель направления проверки выставочных документов '.repeat(20);
  source.steps[0].role = longRole;
  await page.goto('/');
  await page.getByTestId('file-input').setInputFiles(file('long-role.json', source));
  await expect(page.getByTestId('graph-canvas')).toBeVisible();
  await closeNotice(page);
  await tab(page, 'to-be');

  const inspector = page.getByTestId('inspector');
  const head = inspector.locator('.inspector-head');
  const body = inspector.locator('.inspector-body');
  const subline = head.locator('.step-subline');
  await expect(subline).toHaveAttribute('title', new RegExp(longRole.slice(0, 40)));
  const headHeight = (await head.boundingBox())!.height;
  expect(headHeight).toBeLessThan(180);
  await expect(body.getByTestId('apply-step')).toBeVisible();
});

test('на мобильном правая панель не запирает естественную прокрутку', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await load(page);
  await tab(page, 'to-be');
  await page.getByTestId('inspector').scrollIntoViewIfNeeded();
  const overflow = await page.getByTestId('inspector').locator('.inspector-body')
    .evaluate((element) => getComputedStyle(element).overflowY);
  expect(overflow).not.toBe('auto');
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
});

test('после рекомендаций и плана фокус и прокрутка у KPI', async ({ page }) => {
  await page.goto('/');
  await load(page);
  const kpi = page.getByTestId('tobe-compare');

  await tab(page, 'analysis');
  await page.getByTestId('analysis-apply').click();
  await expect(kpi).toBeFocused();
  const headerHeight = (await page.locator('.app-header').boundingBox())!.height;
  const firstTop = (await kpi.boundingBox())!.y;
  expect(firstTop).toBeGreaterThanOrEqual(headerHeight);
  expect(firstTop).toBeLessThan(headerHeight + 96);

  // An ordinary return to To-Be must not refocus the consumed KPI request.
  await tab(page, 'analysis');
  await tab(page, 'to-be');
  expect(await page.evaluate(() => document.activeElement?.id)).not.toBe('tobe-compare');

  // The next explicit recommendation still focuses again.
  await tab(page, 'analysis');
  await page.getByTestId('analysis-apply').click();
  await expect(kpi).toBeFocused();

  await tab(page, 'goal');
  await page.getByTestId('goal-kind').selectOption('cycle_target_min');
  await page.getByTestId('goal-level-result-cautious').click();
  await page.getByTestId('goal-value').fill('140');
  await page.getByTestId('goal-switch-bolder').click();
  await page.getByTestId('goal-apply').click();
  await expect(kpi).toBeFocused();
  const secondTop = (await kpi.boundingBox())!.y;
  expect(secondTop).toBeGreaterThanOrEqual(headerHeight);
  expect(secondTop).toBeLessThan(headerHeight + 96);
});

test('активный пример закрывает список и возвращает фокус', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('sample-P001').click();
  await expect(page.getByTestId('graph-canvas')).toBeVisible();
  await closeNotice(page);

  await page.getByTestId('show-samples').click();
  await expect(page.getByTestId('empty-state')).toBeVisible();
  await page.getByTestId('sample-P001').click();

  // The already active example only closes the list; the process stays open.
  await expect(page.getByTestId('empty-state')).toHaveCount(0);
  await expect(page.getByTestId('show-samples')).toBeFocused();
  await expect(page.getByTestId('tab-as-is')).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByTestId('process-title')).toContainText('Обработка корпоративной заявки');
});

test('та же карточка примера после открытия файлом и ошибки импорта', async ({ page }) => {
  await page.goto('/');
  await load(page, publicFixture('processes/P001.json'));

  // P001 was opened as a file, not through the sample card.
  await page.getByTestId('show-samples').click();
  await page.getByTestId('sample-P001').click();
  await expect(page.getByTestId('empty-state')).toHaveCount(0);
  await expect(page.getByTestId('show-samples')).toBeFocused();
  await expect(page.getByTestId('process-title')).toContainText('Обработка корпоративной заявки');

  // A failed process import must not stop the same snapshot from closing the list.
  await page.getByTestId('file-input').setInputFiles({
    name: 'broken.json', mimeType: 'application/json', buffer: Buffer.from('{"name":\n'),
  });
  await expect(page.getByTestId('process-import-error')).toBeVisible();
  await page.getByTestId('show-samples').click();
  await expect(page.getByTestId('import-error')).toBeVisible();
  await page.getByTestId('sample-P001').click();
  await expect(page.getByTestId('empty-state')).toHaveCount(0);
  await expect(page.getByTestId('show-samples')).toBeFocused();
  await expect(page.getByTestId('process-import-error')).toHaveCount(0);
  await expect(page.getByTestId('import-error')).toHaveCount(0);
  await expect(page.getByTestId('process-title')).toContainText('Обработка корпоративной заявки');
});

test('отложенный импорт сценария под примерами не уводит из Анализа', async ({ page }) => {
  await page.addInitScript(() => {
    const original = File.prototype.text;
    Object.defineProperty(File.prototype, 'text', {
      value: function (this: File) {
        if (this.name !== 'lagged-examples-scenario.json') return original.call(this);
        let release: () => void = () => {};
        const gate = new Promise<void>((resolve) => { release = resolve; });
        const done = gate.then(() => original.call(this));
        Object.assign(window, { finishScenarioRead: () => { release(); return done; } });
        return done;
      },
      configurable: true,
    });
  });
  await page.goto('/');
  await load(page);
  await tab(page, 'to-be');
  await page.getByTestId('scenario-file-input').setInputFiles(file('lagged-examples-scenario.json', scenario('MUSEUM-LOAN-01', [
    { step_id: 'request', technology: 'rpa', rationale: 'Автоматизация регистрации запроса.' },
  ])));
  await expect.poll(() => page.evaluate(() => 'finishScenarioRead' in window)).toBe(true);

  // The selection changes while the scenario file is still being read.
  await tab(page, 'analysis');
  await page.getByTestId('show-samples').click();
  await expect(page.getByTestId('empty-state')).toBeVisible();

  await page.evaluate(async () => {
    await (window as unknown as { finishScenarioRead: () => Promise<string> }).finishScenarioRead();
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  });
  await expect(page.getByTestId('toast')).toContainText('проверен и применён');
  // The valid scenario is applied, but the list and the Analysis tab stay selected.
  await expect(page.getByTestId('empty-state')).toBeVisible();
  await expect(page.getByTestId('continue-process')).toBeVisible();

  await page.getByTestId('continue-process').click();
  await expect(page.getByTestId('tab-analysis')).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('#panel-analysis')).toBeVisible();

  await tab(page, 'to-be');
  await expect(page.getByTestId('scenario-empty')).toHaveCount(0);
});

test('на экране примеров ошибка процесса показывается один раз', async ({ page }) => {
  await page.goto('/');
  await load(page);
  await page.getByTestId('file-input').setInputFiles({
    name: 'broken.json', mimeType: 'application/json', buffer: Buffer.from('{"name":\n'),
  });
  await expect(page.getByTestId('process-import-error')).toBeVisible();

  await page.getByTestId('show-samples').click();
  await expect(page.getByTestId('process-import-error')).toHaveCount(0);
  await expect(page.getByTestId('import-error')).toHaveCount(1);
  await expect(page.getByTestId('import-error')).toContainText(/JSON|строк/i);
});

test.describe('сенсорный экран', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });

  test('свайп по пустому месту схемы прокручивает страницу', async ({ page }) => {
    await page.goto('/');
    await load(page);
    const canvas = page.getByTestId('graph-canvas');
    await canvas.scrollIntoViewIfNeeded();
    const box = (await canvas.boundingBox())!;
    // Start at the left edge of the canvas, beside the nodes: the empty pane.
    const x = box.x + 6;
    const y = Math.min(box.y + box.height / 2, 700);
    await expect.poll(() => page.evaluate(([px, py]) => document.elementFromPoint(px, py)?.className ?? '', [x, y]))
      .toContain('react-flow__pane');
    const before = await page.evaluate(() => window.scrollY);
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    for (let i = 1; i <= 10; i += 1) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y - i * 20 }] });
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(before + 100);
  });
});

test('Ctrl+колесо не зумит схему, а после изменения ширины она снова по центру холста', async ({ page }) => {
  await page.goto('/');
  await load(page);
  const viewport = page.locator('.react-flow__viewport');
  const transform = () => viewport.evaluate((element) => getComputedStyle(element).transform);
  const before = await transform();
  const box = (await page.getByTestId('graph-canvas').boundingBox())!;
  await page.mouse.move(box.x + 8, box.y + box.height / 2);
  await page.keyboard.down('Control');
  await page.mouse.wheel(0, -400);
  await page.keyboard.up('Control');
  await page.waitForTimeout(200);
  expect(await transform()).toBe(before);

  // Same nodes-per-row at both widths, so React Flow is not remounted and must refit on its own.
  await page.setViewportSize({ width: 1400, height: 900 });
  const centered = async () => {
    const canvas = (await page.getByTestId('graph-canvas').boundingBox())!;
    const xs = await page.locator('.step-node').evaluateAll((els) => els.map((el) => el.getBoundingClientRect()));
    const left = Math.min(...xs.map((r) => r.left)) - canvas.x;
    const right = canvas.x + canvas.width - Math.max(...xs.map((r) => r.right));
    return left >= 0 && right >= 0 && Math.abs(left - right) <= 2;
  };
  await expect.poll(centered).toBe(true);
});

test('стрелки упираются в границу узла и на поворотах схемы', async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1010 });
  await page.goto('/');
  await page.getByText('Подготовка ежемесячного').first().click();
  await expect(page.locator('.react-flow__edge')).toHaveCount(4);
  const gaps = await page.evaluate(() => {
    const nodes = new Map<string, { x: number; y: number; w: number; h: number }>();
    for (const el of document.querySelectorAll<HTMLElement>('.react-flow__node')) {
      const m = new DOMMatrix(getComputedStyle(el).transform);
      nodes.set(el.dataset.id!, { x: m.e, y: m.f, w: el.offsetWidth, h: el.offsetHeight });
    }
    return [...document.querySelectorAll('.react-flow__edge')].map((edge) => {
      const path = edge.querySelector<SVGPathElement>('path.react-flow__edge-path')!;
      const end = path.getPointAtLength(path.getTotalLength());
      const id = edge.getAttribute('data-id')!; // edge-<sourceIndex>-<n>
      const sourceIndex = Number(id.split('-')[1]);
      const target = nodes.get(`n${sourceIndex + 1}`)!;
      // Distance from the arrow tip to the target node's border.
      const dx = Math.max(target.x - end.x, 0, end.x - (target.x + target.w));
      const dy = Math.max(target.y - end.y, 0, end.y - (target.y + target.h));
      const inside = dx === 0 && dy === 0
        ? Math.min(end.x - target.x, target.x + target.w - end.x, end.y - target.y, target.y + target.h - end.y)
        : 0;
      return Math.round(Math.max(dx, dy, inside));
    });
  });
  expect(gaps.every((gap) => gap <= 1), `зазоры: ${gaps.join(', ')}`).toBe(true);
});
