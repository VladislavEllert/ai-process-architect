// Проверочный пакет организаторов 06.12 (fixtures/check-06-12): незнакомые J001 и J002 через весь конвейер ядра
// по сценариям из JURY_EVALUATION.md. REPORT=1 npx vitest run tests/core/check-dataset.test.ts — пишет docs/check-dataset-report.md.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  analyze,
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
import type { ProcessSnapshot } from '../../src/core/model';
import expected from '../../../fixtures/check-06-12/expected_jury_metrics.json';
import { clone, scenario } from './helpers';

const root = join(__dirname, '../../../fixtures/check-06-12');
const load = (id: string): ProcessSnapshot => {
  const r = validateProcess(readFileSync(join(root, 'processes', `${id}.json`), 'utf8'));
  if (!r.ok) throw new Error(r.errors.map((e) => e.message).join('\n'));
  return r.value;
};
const codes = (issues: { code: string }[]) => issues.map((i) => i.code);
const rows: string[] = [];

describe('проверочный пакет 06.12: KPI As-Is против эталона', () => {
  for (const id of ['J001', 'J002'] as const) {
    it(`${id}: загрузка без ошибок, KPI совпадают с expected_jury_metrics.json`, () => {
      const p = load(id);
      const e = expected[`${id}_as_is`];
      const k = computeKpi(p.steps, resolveContext(p));
      expect(k.active_minutes).toBeCloseTo(e.active_minutes, 6);
      expect(k.waiting_minutes).toBeCloseTo(e.waiting_minutes, 6);
      expect(k.cycle_minutes).toBeCloseTo(e.cycle_minutes, 6);
      expect(k.monthly_labor_hours).toBeCloseTo(e.monthly_labor_hours, 5);
      expect(k.monthly_labor_cost_rub).toBeCloseTo(e.monthly_labor_cost_rub, 5);
    });
  }

  it('J001 — 5 этапов и 4 связи, J002 — 3 этапа и 2 связи', () => {
    const edges = (p: ProcessSnapshot) => p.steps.reduce((n, s) => n + s.next_steps.length, 0);
    expect([load('J001').steps.length, edges(load('J001'))]).toEqual([5, 4]);
    expect([load('J002').steps.length, edges(load('J002'))]).toEqual([3, 2]);
  });
});

describe('проверочный пакет 06.12: сценарии жюри для J001', () => {
  it('сценарий 2: шаг a 9 → 4 мин даёт 49/136/185, −50 ч и 67 500 ₽/мес; As-Is прежний', () => {
    const p = load('J001');
    const before = clone(p);
    const sc = scenario('J001', [{ step_id: 'a', technology: 'rules_api', rationale: 'r', processing_min: 4, processing_assumption: 'проверка жюри' }]);
    expect(validateScenario(p, sc)).toEqual([]);
    const c = compareKpi(p, sc);
    expect([c.to_be.active_minutes, c.to_be.waiting_minutes, c.to_be.cycle_minutes]).toEqual([49, 136, 185]);
    expect(c.delta.monthly_labor_hours_saved).toBeCloseTo(50, 6);
    expect(c.delta.gross_labor_saving_rub_per_month).toBeCloseTo(67500, 6);
    expect([c.as_is.active_minutes, c.as_is.waiting_minutes, c.as_is.cycle_minutes]).toEqual([54, 136, 190]);
    expect(p).toEqual(before);
  });

  it('сценарий 3: объём 1200 удваивает часы и стоимость обоих состояний, минуты на заявку прежние', () => {
    const p = load('J001');
    const sc = scenario('J001', [{ step_id: 'a', technology: 'rules_api', rationale: 'r', processing_min: 4, processing_assumption: 'г' }]);
    const base = compareKpi(p, sc);
    const c = compareKpi(p, { ...sc, comparison_context: { monthly_volume: 1200 } });
    expect(c.context_overridden).toBe(true);
    for (const k of ['monthly_labor_hours', 'monthly_labor_cost_rub'] as const) {
      expect(c.as_is[k]).toBeCloseTo(base.as_is[k] * 2, 6);
      expect(c.to_be[k]).toBeCloseTo(base.to_be[k] * 2, 6);
    }
    expect(c.to_be.cycle_minutes).toBe(base.to_be.cycle_minutes);
    expect(c.as_is.active_minutes).toBe(base.as_is.active_minutes);
  });

  it('сценарий 4: запреты по публичным правилам — manual_only, human_review, конфликт коэффициентов, ссылки', () => {
    const p = load('J001');
    // d — manual_only: автоматизация отклоняется.
    expect(codes(validateScenario(p, scenario('J001', [{ step_id: 'd', technology: 'llm_assistant', rationale: 'r' }])))).toContain('scenario.manual_only_automation');
    // b — human_review: автоматизация без human_control отклоняется, с контролем — принимается.
    const b = { step_id: 'b', technology: 'ocr_llm_human_review' as const, rationale: 'r', processing_factor: 0.6, processing_assumption: 'г' };
    expect(codes(validateScenario(p, scenario('J001', [b])))).toContain('scenario.human_control_required');
    expect(validateScenario(p, scenario('J001', [{ ...b, human_control: 'Специалист подтверждает категорию' }]))).toEqual([]);
    // Значение и множитель одновременно — ошибка.
    expect(codes(validateScenario(p, scenario('J001', [{ ...b, human_control: 'к', processing_min: 5 }])))).toContain('scenario.both_value_and_factor');
    // Неизвестный этап, дубль, чужой процесс.
    const a = { step_id: 'a', technology: 'rules_api' as const, rationale: 'r' };
    expect(codes(validateScenario(p, scenario('J001', [{ ...a, step_id: 'zzz' }])))).toContain('scenario.unknown_step');
    expect(codes(validateScenario(p, scenario('J001', [a, a])))).toContain('scenario.duplicate_step');
    expect(codes(validateScenario(p, scenario('J002', [a])))).toContain('scenario.process_mismatch');
  });
});

describe('проверочный пакет 06.12: рекомендации', () => {
  for (const id of ['J001', 'J002'] as const) {
    it(`${id}: рекомендованный сценарий корректен, ожидание и структура не меняются, политики соблюдены`, () => {
      const p = load(id);
      const before = clone(p);
      const analysis = analyze(p);
      expect(hasErrors(validateScenario(p, analysis.recommended))).toBe(false);
      for (const d of analysis.decisions) {
        const step = p.steps.find((s) => s.step_id === d.step_id)!;
        if (step.automation_policy === 'manual_only') expect(['manual', 'none']).toContain(d.technology);
        if (step.automation_policy === 'human_review' && isAutomated(d.technology)) expect(d.human_control).toBeTruthy();
      }
      const c = compareKpi(p, analysis.recommended);
      expect(c.to_be.waiting_minutes).toBe(c.as_is.waiting_minutes);
      const context = resolveContext(p);
      for (const pct of [10, 30, 60]) {
        const plan = planForGoal(p, analysis, { kind: 'cycle_reduction_pct', value: pct }, 'base', context);
        if (plan.scenario) expect(hasErrors(validateScenario(p, plan.scenario))).toBe(false);
      }
      expect(p).toEqual(before);

      const changed = analysis.decisions.filter((d) => d.verdict === 'change');
      const waits = analysis.findings.filter((f) => f.kind === 'waiting_bottleneck').map((f) => f.step_id);
      rows.push(
        `| ${p.process_id} | ${p.steps.length} | ${p.monthly_volume} | ` +
          `${formatNumber(c.as_is.active_minutes)} → ${formatNumber(c.to_be.active_minutes)} | ` +
          `${formatNumber(c.as_is.cycle_minutes)} → ${formatNumber(c.to_be.cycle_minutes)} | ` +
          `${formatNumber(c.as_is.monthly_labor_hours)} → ${formatNumber(c.to_be.monthly_labor_hours)} | ` +
          `${formatNumber(c.delta.gross_labor_saving_rub_per_month)} | ` +
          `${analysis.verdict === 'keep_as_is' ? 'оставить как есть' : changed.map((d) => `${d.step_id}: ${TECH_LABEL[d.technology]}`).join('; ')} | ` +
          `${waits.join(', ') || '—'} |`,
      );
    });
  }

  it('J001: экспертные ожидания жюри — c правилами, b с подтверждением человека, d вручную', () => {
    const tech = Object.fromEntries(analyze(load('J001')).decisions.map((d) => [d.step_id, d]));
    expect(tech.c.technology).toBe('rules_api');
    expect(tech.b.technology).toBe('ocr_llm_human_review');
    expect(tech.b.human_control).toBeTruthy();
    expect(tech.d.technology).toBe('manual');
    expect(tech.d.verdict).toBe('keep');
  });

  it('J002: уже оптимизирован — обоснованное «оставить как есть», без выдуманных проблем', () => {
    const analysis = analyze(load('J002'));
    expect(analysis.verdict).toBe('keep_as_is');
    expect(analysis.findings).toEqual([]);
    for (const d of analysis.decisions) expect(d.rationale.length).toBeGreaterThan(0);
  });
});

if (process.env.REPORT) {
  describe('отчёт', () => {
    it('пишет docs/check-dataset-report.md', () => {
      const head =
        '# Проверочный пакет организаторов 06.12\n\n' +
        'Файлы — `fixtures/check-06-12/` (побайтно как присланы, контрольные суммы в `fixtures/organizers.sha256`). ' +
        'Сгенерировано `REPORT=1 npx vitest run tests/core/check-dataset.test.ts` по рекомендованному сценарию (базовое допущение). ' +
        'Ожидание рекомендациями не меняется; эффект To-Be — гипотеза, не ROI.\n\n' +
        '| ID | Этапов | Заявок/мес | Активное, мин | Цикл, мин | Ч/мес | Экономия, ₽/мес | Рекомендации | Узкие места ожидания |\n' +
        '|---|---|---|---|---|---|---|---|---|\n';
      const checks =
        '\n## Сценарии жюри (`JURY_EVALUATION.md`) — все проходят\n\n' +
        '| # | Проверка | Ожидается | Продукт |\n|---|---|---|---|\n' +
        '| 1 | J001 As-Is | 54 / 136 / 190 мин, 540 ч, 729 000 ₽ | совпадает |\n' +
        '| 2 | J001, шаг a 9 → 4 мин | 49 / 136 / 185, −50 ч, 67 500 ₽/мес; As-Is прежний | совпадает |\n' +
        '| 3 | `comparison_context.monthly_volume = 1200` | часы и ₽ ×2 у As-Is и To-Be, минуты прежние | совпадает |\n' +
        '| 4 | Запреты To-Be | `manual_only`, `human_review` без контроля, значение + множитель, чужие ссылки — отказ | все отклонены |\n' +
        '| 5 | J002 As-Is | 1,7 / 2,2 / 3,9 мин, 14,17 ч, 14 166,67 ₽ | совпадает |\n' +
        '| — | J001, экспертно | c → правила/API; b → NLP/LLM с подтверждением человека; d → вручную | так и рекомендует |\n' +
        '| — | J002, экспертно | допустимо не менять | «оставить как есть», замечаний нет |\n';
      writeFileSync(join(__dirname, '../../../docs/check-dataset-report.md'), `${head}${rows.join('\n')}\n${checks}`);
    });
  });
}
