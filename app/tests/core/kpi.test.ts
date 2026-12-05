import { describe, expect, it } from 'vitest';
import type { Metrics, Process, Scenario } from '../../src/core/model';
import { computeDelta, computeKpi, isContextOverridden, reductionPercent, resolveContext } from '../../src/core/kpi';
import { formatHours, formatMinutes, formatPercent, formatRub } from '../../src/core/format';
import expected from '../../../fixtures/Test data/tests/expected_public_metrics.json';
import p001 from '../../../fixtures/Test data/processes/P001.json';
import p002 from '../../../fixtures/Test data/processes/P002.json';
import p003 from '../../../fixtures/Test data/processes/P003.json';
import s001 from '../../../fixtures/Test data/scenario_P001_to_be.json';

const MIN_EPS = 1e-9;
const MONEY_EPS = 0.01;

const ctxOf = (p: Process) => ({ monthly_volume: p.monthly_volume, hourly_cost_rub: p.hourly_cost_rub });

function expectMetrics(actual: Metrics, exp: Metrics) {
  expect(actual.active_minutes).toBeCloseTo(exp.active_minutes, 9);
  expect(actual.waiting_minutes).toBeCloseTo(exp.waiting_minutes, 9);
  expect(actual.cycle_minutes).toBeCloseTo(exp.cycle_minutes, 9);
  expect(Math.abs(actual.monthly_labor_hours - exp.monthly_labor_hours)).toBeLessThan(MONEY_EPS);
  expect(Math.abs(actual.monthly_labor_cost_rub - exp.monthly_labor_cost_rub)).toBeLessThan(MONEY_EPS);
}

// Минимальное применение P001-сценария для проверки KPI; полное — в core/scenario (C3).
function p001ToBeSteps() {
  const byId = new Map((s001 as Scenario).step_overrides.map((o) => [o.step_id, o]));
  return (p001 as Process).steps.map((s) => ({
    processing_min: byId.get(s.step_id)?.processing_min ?? s.processing_min,
    waiting_min: byId.get(s.step_id)?.waiting_min ?? s.waiting_min,
  }));
}

describe('computeKpi — эталоны организаторов', () => {
  it('P02: As-Is P001 = 68 / 245 / 313, 1133,33 ч, 1 360 000 ₽', () => {
    const p = p001 as Process;
    expectMetrics(computeKpi(p.steps, ctxOf(p)), expected.P001_as_is);
  });

  it('P08: As-Is P002 = 155 / 525 / 680', () => {
    const p = p002 as Process;
    expectMetrics(computeKpi(p.steps, ctxOf(p)), expected.P002_as_is);
  });

  it('P003 с дробными минутами = 2,9 / 3,4 / 6,3', () => {
    const p = p003 as Process;
    expectMetrics(computeKpi(p.steps, ctxOf(p)), expected.P003_as_is);
  });

  it('P03: To-Be P001 = 42 / 206 / 248 и эффект 520 000 ₽, 433,33 ч', () => {
    const p = p001 as Process;
    const asIs = computeKpi(p.steps, ctxOf(p));
    const toBe = computeKpi(p001ToBeSteps(), ctxOf(p));
    expectMetrics(toBe, expected.P001_to_be);
    const d = computeDelta(asIs, toBe);
    const e = expected.P001_delta;
    expect(d.active_saved_per_case_min).toBeCloseTo(e.active_saved_per_case_min, 9);
    expect(d.cycle_saved_per_case_min).toBeCloseTo(e.cycle_saved_per_case_min, 9);
    expect(Math.abs(d.monthly_labor_hours_saved - e.monthly_labor_hours_saved)).toBeLessThan(MONEY_EPS);
    expect(Math.abs(d.gross_labor_saving_rub_per_month - e.gross_labor_saving_rub_per_month)).toBeLessThan(MONEY_EPS);
    expect(d.active_reduction_percent!).toBeCloseTo(e.active_reduction_percent, 3);
    expect(d.cycle_reduction_percent!).toBeCloseTo(e.cycle_reduction_percent, 3);
  });
});

describe('computeKpi — свойства', () => {
  const p = p001 as Process;

  it('P04: объём ×2 удваивает часы и стоимость, минуты прежние', () => {
    const base = computeKpi(p.steps, ctxOf(p));
    const doubled = computeKpi(p.steps, { ...ctxOf(p), monthly_volume: 2000 });
    expect(doubled.monthly_labor_hours).toBeCloseTo(base.monthly_labor_hours * 2, 6);
    expect(doubled.monthly_labor_cost_rub).toBeCloseTo(base.monthly_labor_cost_rub * 2, 6);
    expect(doubled.cycle_minutes).toBe(base.cycle_minutes);
  });

  it('P05: ставка 1200 → 1500 даёт +25% стоимости, часы и минуты прежние', () => {
    const base = computeKpi(p.steps, ctxOf(p));
    const r = computeKpi(p.steps, { ...ctxOf(p), hourly_cost_rub: 1500 });
    expect(r.monthly_labor_cost_rub).toBeCloseTo(base.monthly_labor_cost_rub * 1.25, 6);
    expect(r.monthly_labor_hours).toBe(base.monthly_labor_hours);
  });

  it('ожидание влияет на цикл, но не на часы и стоимость', () => {
    const more = p.steps.map((s) => ({ ...s, waiting_min: s.waiting_min + 100 }));
    const base = computeKpi(p.steps, ctxOf(p));
    const r = computeKpi(more, ctxOf(p));
    expect(r.cycle_minutes).toBe(base.cycle_minutes + 100 * p.steps.length);
    expect(r.monthly_labor_hours).toBe(base.monthly_labor_hours);
    expect(r.monthly_labor_cost_rub).toBe(base.monthly_labor_cost_rub);
  });

  it('ставка 0 даёт стоимость 0, часы считаются', () => {
    const r = computeKpi(p.steps, { ...ctxOf(p), hourly_cost_rub: 0 });
    expect(r.monthly_labor_cost_rub).toBe(0);
    expect(r.monthly_labor_hours).toBeGreaterThan(0);
  });

  it('error_rate не влияет на расчёт', () => {
    const noisy = p.steps.map((s) => ({ ...s, error_rate: 0.9 }));
    expect(computeKpi(noisy, ctxOf(p))).toEqual(computeKpi(p.steps, ctxOf(p)));
  });

  it('процент при нулевой базе не определён; ухудшение отрицательно', () => {
    expect(reductionPercent(0, 0)).toBeNull();
    expect(reductionPercent(10, 12)).toBeCloseTo(-20, 9);
    const zero = computeKpi([{ processing_min: 0, waiting_min: 0 }], ctxOf(p));
    const d = computeDelta(zero, zero);
    expect(d.active_reduction_percent).toBeNull();
    expect(d.cycle_reduction_percent).toBeNull();
  });
});

describe('resolveContext', () => {
  const p = p001 as Process;
  const sc = (cc?: Scenario['comparison_context']): Scenario => ({
    scenario_id: 'x', process_id: p.process_id, name: 'x', step_overrides: [], comparison_context: cc,
  });

  it('без comparison_context берёт значения As-Is', () => {
    const c = resolveContext(p, sc());
    expect(c).toEqual(ctxOf(p));
    expect(isContextOverridden(p, c)).toBe(false);
  });

  it('одно поле из сценария, второе из As-Is', () => {
    const c = resolveContext(p, sc({ monthly_volume: 2000 }));
    expect(c).toEqual({ monthly_volume: 2000, hourly_cost_rub: 1200 });
    expect(isContextOverridden(p, c)).toBe(true);
  });

  it('ставка 0 из сценария не подменяется значением As-Is', () => {
    expect(resolveContext(p, sc({ hourly_cost_rub: 0 })).hourly_cost_rub).toBe(0);
  });
});

describe('форматирование', () => {
  const norm = (s: string) => s.replace(/[  ]/g, ' ');

  it('минуты без хвоста плавающей точки', () => {
    expect(norm(formatMinutes(0.4 + 0.3 + 2.0 + 0.2))).toBe('2,9 мин');
    expect(norm(formatMinutes(313))).toBe('313 мин');
  });

  it('часы и рубли — два знака', () => {
    expect(norm(formatHours(14.5))).toBe('14,50 ч');
    expect(norm(formatRub(1360000))).toBe('1 360 000,00 ₽');
  });

  it('процент: null → «не определён»', () => {
    expect(formatPercent(null)).toBe('не определён');
    expect(norm(formatPercent(20.7668))).toBe('20,8 %');
  });

  it('эталонная точность минут', () => {
    expect(Math.abs(0.4 + 0.3 + 2.0 + 0.2 - 2.9)).toBeLessThan(MIN_EPS);
  });
});
