// Прогон синтетических процессов fixtures/generated через весь конвейер ядра.
// REPORT=1 npx vitest run tests/core/generated.test.ts — дополнительно пишет сводку fixtures/generated/REPORT.md.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  analyze,
  applyScenario,
  compareKpi,
  computeKpi,
  formatNumber,
  hasErrors,
  isAutomated,
  planForGoal,
  resolveContext,
  TECH_LABEL,
  validateProcess,
  validateScenario,
} from '../../src/core';

const root = join(__dirname, '../../../fixtures/generated');
const files = (dir: string) => readdirSync(join(root, dir)).filter((f) => f.endsWith('.json')).sort();
const read = (dir: string, f: string) => readFileSync(join(root, dir, f), 'utf8');

const rows: string[] = [];

describe('синтетические валидные процессы', () => {
  for (const file of files('valid')) {
    it(file, () => {
      const r = validateProcess(read('valid', file));
      expect(r.ok, JSON.stringify(!r.ok && r.errors)).toBe(true);
      if (!r.ok) return;
      const process = r.value;
      const before = JSON.stringify(process);
      const analysis = analyze(process);

      // Рекомендованный сценарий корректен и не трогает ожидание и структуру.
      const scenario = analysis.recommended;
      expect(hasErrors(validateScenario(process, scenario))).toBe(false);
      const toBe = applyScenario(process, scenario);
      expect(toBe.steps.map((s) => s.step_id)).toEqual(process.steps.map((s) => s.step_id));
      toBe.steps.forEach((s, i) => {
        const src = process.steps[i];
        expect(s.waiting_min).toBe(src.waiting_min);
        expect(s.next_steps).toEqual(src.next_steps);
        expect(s.processing_min).toBeLessThanOrEqual(src.processing_min);
      });

      // Политики: manual_only не автоматизируется, human_review с автоматизацией — с контролем человека.
      for (const d of analysis.decisions) {
        const step = process.steps.find((s) => s.step_id === d.step_id)!;
        if (step.automation_policy === 'manual_only') {
          expect(['manual', 'none']).toContain(d.technology);
          expect(d.verdict).toBe('keep');
        }
        if (step.automation_policy === 'human_review' && isAutomated(d.technology)) {
          expect(d.human_control).toBeTruthy();
        }
        expect(d.rationale.length).toBeGreaterThan(0);
        // Мера против ожидания — ровно у узких мест; ручные этапы получают подсказки человеку.
        expect(Boolean(d.waiting)).toBe(analysis.findings.some((f) => f.kind === 'waiting_bottleneck' && f.step_id === d.step_id));
        if (step.automation_policy === 'manual_only') expect(d.human_support?.length).toBeGreaterThan(0);
      }

      // Цель → план отвечает на любую цель, не падает и не нарушает границу.
      const context = resolveContext(process);
      const asIs = computeKpi(process.steps, context);
      for (const pct of [5, 20, 60]) {
        const plan = planForGoal(process, analysis, { kind: 'cycle_reduction_pct', value: pct }, 'base', context);
        expect(plan.theoretical_limit.cycle_min).toBeLessThanOrEqual(asIs.cycle_minutes + 1e-9);
        if (plan.scenario) expect(hasErrors(validateScenario(process, plan.scenario))).toBe(false);
      }

      // As-Is не изменился.
      expect(JSON.stringify(process)).toBe(before);

      const cmp = compareKpi(process, scenario);
      const changed = analysis.decisions.filter((d) => d.verdict === 'change');
      rows.push(
        `| ${process.process_id} | ${process.name} | ${process.steps.length} | ${process.monthly_volume} | ` +
          `${formatNumber(cmp.as_is.active_minutes)} → ${formatNumber(cmp.to_be.active_minutes)} | ` +
          `${formatNumber(cmp.as_is.cycle_minutes)} → ${formatNumber(cmp.to_be.cycle_minutes)} | ` +
          `${formatNumber(cmp.delta.monthly_labor_hours_saved)} | ` +
          `${analysis.verdict === 'keep_as_is' ? 'оставить как есть' : changed.map((d) => `${d.step_id}: ${TECH_LABEL[d.technology]}`).join('; ') || '—'} | ` +
          `${analysis.findings.filter((f) => f.kind === 'waiting_bottleneck').map((f) => f.step_id).join(', ') || '—'} |`,
      );
    });
  }
});

describe('синтетические невалидные процессы', () => {
  for (const file of files('invalid')) {
    it(file, () => {
      const r = validateProcess(read('invalid', file));
      expect(r.ok).toBe(false);
      if (r.ok) return;
      expect(r.errors.length).toBeGreaterThan(0);
      for (const e of r.errors) expect(e.message).toMatch(/[А-Яа-яЁё]/);
    });
  }
});

if (process.env.REPORT) {
  describe('отчёт', () => {
    it('пишет REPORT.md', () => {
      const head =
        '# Прогон синтетических процессов\n\n' +
        'Сгенерировано `REPORT=1 npx vitest run tests/core/generated.test.ts` по рекомендованному сценарию (базовое допущение). ' +
        'Ожидание рекомендациями не меняется; эффект — гипотеза.\n\n' +
        '| ID | Процесс | Этапов | Заявок/мес | Активное, мин | Цикл, мин | Ч/мес высвобождено | Рекомендации | Узкие места ожидания |\n' +
        '|---|---|---|---|---|---|---|---|---|\n';
      writeFileSync(join(root, 'REPORT.md'), `${head}${rows.join('\n')}\n`);
    });
  });
}
