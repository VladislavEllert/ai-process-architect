import { describe, expect, it } from 'vitest';
import { applyScenario, compareKpi, exportScenario, parseScenario, validateScenario, withOverride } from '../../src/core/scenario';
import { emptyScenario } from '../../src/core/model';
import expected from '../../../fixtures/Test data/tests/expected_public_metrics.json';
import { clone, raw, scenario, snapshot } from './helpers';

const P = () => snapshot(raw.P001);
const codes = (issues: { code: string }[]) => issues.map((i) => i.code);

describe('сценарий организаторов P001', () => {
  it('P03/T03: 42/206/248, 700 ч, 840 000 ₽, эффект 520 000 ₽ и 433,33 ч', () => {
    const p = P();
    expect(validateScenario(p, raw.S001)).toEqual([]);
    const c = compareKpi(p, raw.S001);
    expect(c.to_be.active_minutes).toBe(42);
    expect(c.to_be.waiting_minutes).toBe(206);
    expect(c.to_be.cycle_minutes).toBe(248);
    expect(c.to_be.monthly_labor_hours).toBeCloseTo(expected.P001_to_be.monthly_labor_hours, 2);
    expect(c.to_be.monthly_labor_cost_rub).toBeCloseTo(840000, 2);
    expect(c.delta.gross_labor_saving_rub_per_month).toBeCloseTo(520000, 2);
    expect(c.delta.monthly_labor_hours_saved).toBeCloseTo(433.333333, 2);
    expect(c.delta.active_reduction_percent!).toBeCloseTo(38.2353, 3);
    expect(c.delta.cycle_reduction_percent!).toBeCloseTo(20.7668, 3);
  });

  it('те же шаги, id, порядок, связи и политики; исходный снимок не меняется (P16)', () => {
    const p = P();
    const before = clone(p);
    const t = applyScenario(p, raw.S001);
    expect(t.steps.map((s) => [s.step_id, s.next_steps, s.automation_policy, s.action_type, s.name, s.role]))
      .toEqual(p.steps.map((s) => [s.step_id, s.next_steps, s.automation_policy, s.action_type, s.name, s.role]));
    expect(p).toEqual(before);
    expect(p).toEqual(raw.P001);
    expect(compareKpi(p, emptyScenario(p)).to_be).toEqual(compareKpi(p, emptyScenario(p)).as_is);
  });

  it('parseScenario принимает файл организаторов', () => {
    const r = parseScenario(JSON.stringify(raw.S001));
    expect(r.ok).toBe(true);
  });
});

describe('условия сравнения (P04, P05)', () => {
  it('P04: объём 2000 в comparison_context удваивает часы и стоимость обоих состояний', () => {
    const p = P();
    const base = compareKpi(p, raw.S001);
    const c = compareKpi(p, { ...raw.S001, comparison_context: { monthly_volume: 2000 } });
    expect(c.context_overridden).toBe(true);
    expect(c.as_is.monthly_labor_hours).toBeCloseTo(base.as_is.monthly_labor_hours * 2, 6);
    expect(c.to_be.monthly_labor_cost_rub).toBeCloseTo(base.to_be.monthly_labor_cost_rub * 2, 6);
    expect(c.to_be.cycle_minutes).toBe(base.to_be.cycle_minutes);
    expect(compareKpi(p, raw.S001).context_overridden).toBe(false);
  });

  it('P05: ставка 1500 даёт +25% стоимости обоих состояний, длительности прежние', () => {
    const p = P();
    const base = compareKpi(p, raw.S001);
    const c = compareKpi(p, { ...raw.S001, comparison_context: { hourly_cost_rub: 1500 } });
    expect(c.as_is.monthly_labor_cost_rub).toBeCloseTo(base.as_is.monthly_labor_cost_rub * 1.25, 6);
    expect(c.to_be.monthly_labor_cost_rub).toBeCloseTo(base.to_be.monthly_labor_cost_rub * 1.25, 6);
    expect(c.to_be.active_minutes).toBe(base.to_be.active_minutes);
  });
});

describe('множитель и значение', () => {
  const o = (extra: object) => ({ step_id: 's2', technology: 'ocr_llm_human_review' as const, rationale: 'r', human_control: 'Специалист подтверждает', ...extra });

  it('P12: 18 мин × 0,5 = 9; повторное применение — снова 9', () => {
    const p = P();
    const sc = scenario('P001', [o({ processing_factor: 0.5, processing_assumption: 'гипотеза' })]);
    expect(validateScenario(p, sc)).toEqual([]);
    const t1 = applyScenario(p, sc);
    expect(t1.steps[1].processing_min).toBe(9);
    expect(applyScenario(p, sc).steps[1].processing_min).toBe(9);
  });

  it('P11: значение и множитель одновременно — понятная ошибка', () => {
    const p = P();
    const issues = validateScenario(p, scenario('P001', [o({ processing_min: 5, processing_factor: 0.5, processing_assumption: 'г' })]));
    expect(codes(issues)).toContain('scenario.both_value_and_factor');
    expect(issues.find((i) => i.code === 'scenario.both_value_and_factor')!.message).toMatch(/что-то одно/);
    const parsed = parseScenario(JSON.stringify(scenario('P001', [o({ waiting_min: 5, waiting_factor: 0.5, waiting_assumption: 'г' })])));
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) expect(codes(parsed.errors)).toContain('scenario.both_value_and_factor');
  });

  it('изменённое время без допущения — ошибка', () => {
    const p = P();
    expect(codes(validateScenario(p, scenario('P001', [o({ processing_min: 5 })])))).toContain('scenario.processing_assumption_required');
  });

  it('P15: сокращение ожидания без waiting_assumption — отказ', () => {
    const p = P();
    expect(codes(validateScenario(p, scenario('P001', [o({ waiting_min: 10 })])))).toContain('scenario.waiting_assumption_required');
  });

  it('отрицательный множитель — ошибка схемы', () => {
    const p = P();
    expect(codes(validateScenario(p, scenario('P001', [o({ processing_factor: -1, processing_assumption: 'г' })])))).toContain('schema.minimum');
  });

  it('множитель > 1 (ухудшение) допустим и даёт отрицательный эффект', () => {
    const p = P();
    const sc = scenario('P001', [o({ processing_factor: 2, processing_assumption: 'г' })]);
    expect(validateScenario(p, sc)).toEqual([]);
    expect(compareKpi(p, sc).delta.active_saved_per_case_min).toBe(-18);
  });
});

describe('P13: логическая валидация сценария', () => {
  it('неизвестный step_id, дубль step_id, чужой process_id', () => {
    const p = P();
    const ov = { step_id: 's1', technology: 'rules_api' as const, rationale: 'r' };
    expect(codes(validateScenario(p, scenario('P001', [{ ...ov, step_id: 'zzz' }])))).toContain('scenario.unknown_step');
    expect(codes(validateScenario(p, scenario('P001', [ov, ov])))).toContain('scenario.duplicate_step');
    expect(codes(validateScenario(p, scenario('P999', [ov])))).toContain('scenario.process_mismatch');
  });

  it('битый JSON сценария — ошибка разбора', () => {
    const r = parseScenario('{ "scenario_id": ');
    expect(r.ok).toBe(false);
  });

  it('лишнее поле в изменении (например, попытка сменить политику) — ошибка схемы', () => {
    const p = P();
    const sc = scenario('P001', [{ step_id: 's1', technology: 'rules_api', rationale: 'r', automation_policy: 'allow' } as never]);
    expect(codes(validateScenario(p, sc))).toContain('schema.additionalProperties');
  });
});

describe('политики автоматизации (P10, P14)', () => {
  it('P10: manual_only + автоматизированная технология — отказ', () => {
    const p = P();
    for (const t of ['rpa', 'rules_api', 'llm_assistant', 'ocr_llm_human_review'] as const) {
      expect(codes(validateScenario(p, scenario('P001', [{ step_id: 's5', technology: t, rationale: 'r' }])))).toContain('scenario.manual_only_automation');
    }
  });

  it('P10: manual_only + manual без изменения времени — без замечаний; ожидание — по отдельной гипотезе', () => {
    const p = P();
    const sc = scenario('P001', [{ step_id: 's5', technology: 'manual', rationale: 'r', waiting_min: 110, waiting_assumption: 'организация очереди' }]);
    expect(validateScenario(p, sc)).toEqual([]);
  });

  it('решение 4: manual_only + manual + снижение активного времени — принято с предупреждением', () => {
    const p = P();
    const issues = validateScenario(p, scenario('P001', [{ step_id: 's5', technology: 'manual', rationale: 'r', processing_min: 8, processing_assumption: 'чек-лист' }]));
    expect(issues.map((i) => [i.code, i.severity])).toEqual([['scenario.manual_only_org_hypothesis', 'warning']]);
  });

  it('решение 4: manual_only + none + снижение активного времени — отказ', () => {
    const p = P();
    expect(codes(validateScenario(p, scenario('P001', [{ step_id: 's5', technology: 'none', rationale: 'r', processing_min: 8, processing_assumption: 'г' }])))).toContain('scenario.none_reduces_time');
  });

  it('P14: human_review + автоматизация без human_control — отказ; с контролем — принято', () => {
    const p = P();
    const ov = { step_id: 's2', technology: 'ocr_llm_human_review' as const, rationale: 'r' };
    expect(codes(validateScenario(p, scenario('P001', [ov])))).toContain('scenario.human_control_required');
    expect(codes(validateScenario(p, scenario('P001', [{ ...ov, human_control: '   ' }])))).toContain('scenario.human_control_required');
    expect(validateScenario(p, scenario('P001', [{ ...ov, human_control: 'Специалист подтверждает данные' }]))).toEqual([]);
    expect(validateScenario(p, scenario('P001', [{ ...ov, technology: 'manual' }]))).toEqual([]);
  });
});

describe('экспорт и редактирование', () => {
  it('F2: экспорт → разбор → те же KPI', () => {
    const p = P();
    const sc = { ...raw.S001, comparison_context: { monthly_volume: 1500 } };
    const r = parseScenario(exportScenario(sc));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(compareKpi(p, r.value)).toEqual(compareKpi(p, sc));
  });

  it('экспорт не пишет undefined и лишние поля', () => {
    const sc = scenario('P001', [{ step_id: 's1', technology: 'rules_api', rationale: 'r', processing_min: undefined }]);
    expect(exportScenario(sc)).not.toMatch(/processing_min/);
  });

  it('withOverride заменяет изменение на месте и удаляет по null', () => {
    const a = { step_id: 's1', technology: 'rules_api' as const, rationale: 'a' };
    const b = { step_id: 's3', technology: 'rules_api' as const, rationale: 'b' };
    let sc = scenario('P001', [a, b]);
    sc = withOverride(sc, { ...a, rationale: 'a2' }, 's1');
    expect(sc.step_overrides.map((o) => o.rationale)).toEqual(['a2', 'b']);
    sc = withOverride(sc, null, 's1');
    expect(sc.step_overrides.map((o) => o.step_id)).toEqual(['s3']);
  });
});

describe('после ревью: место ошибки, грязный вход, другие процессы', () => {
  it('одна ошибка на одно нарушение, с путём и этапом', () => {
    const p = P();
    const issues = validateScenario(p, scenario('P001', [{ step_id: 's2', technology: 'manual', rationale: 'r', processing_min: 5 }]));
    expect(issues).toHaveLength(1);
    expect(issues[0]).toMatchObject({ code: 'scenario.processing_assumption_required', path: '/step_overrides/0/processing_assumption', step_id: 's2' });
    const mo = validateScenario(p, scenario('P001', [{ step_id: 's5', technology: 'rpa', rationale: 'r' }]));
    expect(mo[0]).toMatchObject({ path: '/step_overrides/0/technology', step_id: 's5' });
    expect(mo[0].message).toMatch(/Этап 5/);
  });

  it('грязный вход из интерфейса не роняет валидацию', () => {
    const p = P();
    for (const bad of [null, undefined, 'строка', {}, { ...raw.S001, step_overrides: {} }, { ...raw.S001, step_overrides: [null, 'x'] }]) {
      expect(() => validateScenario(p, bad as never)).not.toThrow();
      expect(validateScenario(p, bad as never).length).toBeGreaterThan(0);
    }
  });

  it('пробелы вместо обоснования и допущения — ошибка', () => {
    const p = P();
    const c = codes(validateScenario(p, scenario('P001', [{ step_id: 's1', technology: 'rules_api', rationale: '  ', processing_min: 3, processing_assumption: ' ' }])));
    expect(c).toEqual(expect.arrayContaining(['scenario.rationale_required', 'scenario.processing_assumption_required']));
  });

  it('чужой процесс: только ошибка process_id, без ошибок этапов', () => {
    const p = P();
    const issues = validateScenario(p, scenario('P002', [{ step_id: 's5', technology: 'rpa', rationale: 'r' }]));
    expect(codes(issues)).toEqual(['scenario.process_mismatch']);
  });

  it('сценарий для P002 и P003 применяется по тем же правилам', () => {
    const q = snapshot(raw.P002);
    const sc = scenario('P002', [
      { step_id: 's3', technology: 'llm_assistant', rationale: 'r', processing_factor: 0.5, processing_assumption: 'г', human_control: 'Аналитик сверяет' },
      { step_id: 's4', technology: 'manual', rationale: 'r', waiting_factor: 0.5, waiting_assumption: 'регламент' },
    ]);
    expect(validateScenario(q, sc)).toEqual([]);
    const c = compareKpi(q, sc);
    expect(c.to_be.active_minutes).toBeCloseTo(155 - 27.5, 9);
    expect(c.to_be.waiting_minutes).toBe(525 - 240);
    const r = snapshot(raw.P003);
    expect(compareKpi(r, emptyScenario(r)).delta.cycle_saved_per_case_min).toBe(0);
  });

  it('manual_only + manual + множитель 0 — предупреждение, не ошибка', () => {
    const p = P();
    const issues = validateScenario(p, scenario('P001', [{ step_id: 's4', technology: 'manual', rationale: 'r', processing_factor: 0, processing_assumption: 'г' }]));
    expect(issues.map((i) => i.severity)).toEqual(['warning']);
  });

  it('allow + none + снижение времени — предупреждение', () => {
    const p = P();
    const issues = validateScenario(p, scenario('P001', [{ step_id: 's1', technology: 'none', rationale: 'r', processing_min: 1, processing_assumption: 'г' }]));
    expect(issues.map((i) => [i.code, i.severity])).toEqual([['scenario.none_with_change', 'warning']]);
  });

  it('applyScenario и compareKpi не меняют объект сценария', () => {
    const p = P();
    const sc = clone(raw.S001);
    applyScenario(p, sc);
    compareKpi(p, sc);
    expect(sc).toEqual(raw.S001);
  });

  it('withOverride добавляет новое изменение и отвергает чужой step_id', () => {
    const sc = withOverride(scenario('P001', []), { step_id: 's1', technology: 'rules_api', rationale: 'r' }, 's1');
    expect(sc.step_overrides.map((o) => o.step_id)).toEqual(['s1']);
    expect(() => withOverride(sc, { step_id: 's2', technology: 'manual', rationale: 'r' }, 's1')).toThrow();
  });
});
