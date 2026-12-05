import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import type { Process } from '../../src/core/model';
import { analyze, emptyScenario, hasErrors, planForGoal, validateProcessValue, validateScenario, withOverride } from '../../src/core';
import { buildContextCandidate, buildOverrideCandidate, draftForStep, scenarioIsEmpty } from '../../src/lib/scenarioDraft';
import { goalFromValue, goalInput, outcomeMessage, plansForLevels } from '../../src/lib/goal';
import p001 from '../../../fixtures/Test data/processes/P001.json';

const snapshot = (() => {
  const result = validateProcessValue(JSON.parse(JSON.stringify(p001 as Process)));
  if (!result.ok) throw new Error(result.errors.map((e) => e.message).join('\n'));
  return result.value;
})();

const baseScenario = emptyScenario(snapshot);
const ctx = { monthly_volume: snapshot.monthly_volume, hourly_cost_rub: snapshot.hourly_cost_rub };
const s1 = snapshot.steps[0];

describe('контекст сравнения в UI-слое', () => {
  it('P04: объём 2000 попадает в comparison_context и проходит validateScenario', () => {
    const built = buildContextCandidate(snapshot, baseScenario, '2000', '1200');
    expect(built.scenario?.comparison_context).toEqual({ monthly_volume: 2000 });
    expect(hasErrors(built.issues)).toBe(false);
  });

  it('возврат к исходным значениям удаляет comparison_context', () => {
    const changed = buildContextCandidate(snapshot, baseScenario, '2000', '1200').scenario!;
    const reset = buildContextCandidate(snapshot, changed, '1000', '1200').scenario!;
    expect(reset.comparison_context).toBeUndefined();
  });

  it('невалидный объём не подменяет последний валидный сценарий', () => {
    for (const value of ['0', '-3', '1,5', '', 'abc']) {
      const built = buildContextCandidate(snapshot, baseScenario, value, '1200');
      expect(built.scenario).toBeNull();
      expect(built.issues.some((i) => i.severity === 'error' && i.path.includes('monthly_volume'))).toBe(true);
    }
  });

  it('fast-check: любой целый объём ≥ 1 принимается ядром', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 1_000_000 }), (volume) => {
        const built = buildContextCandidate(snapshot, baseScenario, String(volume), '1200');
        expect(built.scenario?.comparison_context?.monthly_volume).toBe(volume);
        expect(hasErrors(built.issues)).toBe(false);
      }),
      { numRuns: 60 },
    );
  });
});

describe('черновик изменения этапа', () => {
  it('множитель 0,5 создаёт валидный сценарий с допущением', () => {
    const draft = draftForStep(s1, undefined);
    const next = {
      ...draft,
      technology: 'rules_api' as const,
      rationale: 'Интеграция с формой.',
      processingMode: 'factor' as const,
      processingFactor: '0,5',
      processingAssumption: 'Половина ввода автоматизируется.',
    };
    const built = buildOverrideCandidate(snapshot, baseScenario, s1, next);
    expect(hasErrors(built.issues)).toBe(false);
    expect(built.scenario?.step_overrides[0].processing_factor).toBe(0.5);
    expect(built.scenario?.step_overrides[0].processing_min).toBeUndefined();
    expect(validateScenario(snapshot, built.scenario!)).toEqual([]);
  });

  it('без допущения ядро возвращает понятную ошибку, сценарий не применяется', () => {
    const draft = draftForStep(s1, undefined);
    const next = {
      ...draft,
      technology: 'rules_api' as const,
      rationale: 'Интеграция.',
      processingMode: 'value' as const,
      processingValue: '4',
    };
    const built = buildOverrideCandidate(snapshot, baseScenario, s1, next);
    expect(hasErrors(built.issues)).toBe(true);
    expect(built.issues.some((i) => i.code === 'scenario.processing_assumption_required')).toBe(true);
  });

  it('дробное значение с запятой разбирается как число', () => {
    const draft = draftForStep(s1, undefined);
    const next = {
      ...draft,
      technology: 'manual' as const,
      rationale: 'Организационное изменение.',
      processingMode: 'value' as const,
      processingValue: '4,5',
      processingAssumption: 'Меньше повторного ввода.',
    };
    const built = buildOverrideCandidate(snapshot, baseScenario, s1, next);
    expect(built.scenario?.step_overrides[0].processing_min).toBe(4.5);
  });

  it('сброс этапа возвращает пустой сценарий', () => {
    const withStep = withOverride(baseScenario, { step_id: s1.step_id, technology: 'manual', rationale: 'x' }, s1.step_id);
    expect(scenarioIsEmpty(withStep)).toBe(false);
    const reset = withOverride(withStep, null, s1.step_id);
    expect(scenarioIsEmpty(reset)).toBe(true);
  });
});

describe('цель: парсинг, три уровня и честный нулевой контекст', () => {
  it('пустая и процентная цель разбираются с проверкой ядра', () => {
    expect(goalInput('cycle_reduction_pct', '', ctx).goal).toBeNull();
    expect(goalInput('cycle_reduction_pct', '20', ctx).issues).toEqual([]);
    expect(goalInput('cycle_reduction_pct', '120', ctx).issues.some((i) => i.code === 'goal.value')).toBe(true);
  });

  it('P001 при 6% базово достижимо, а на осторожном уровне нужен более смелый', () => {
    const analysis = analyze(snapshot);
    const plans = plansForLevels(snapshot, analysis, goalFromValue('cycle_reduction_pct', 6), ctx);
    expect(plans.map((p) => p.level)).toEqual(['cautious', 'base', 'bold']);
    expect(plans[0].plan?.outcome).toBe('achievable_at_bolder_level');
    expect(plans[1].plan?.outcome).toBe('achievable');
    expect(plans[1].plan?.scenario && !hasErrors(validateScenario(snapshot, plans[1].plan!.scenario!))).toBe(true);
  });

  it('ставка 0: цель в рублях недостижима, сообщение без Infinity', () => {
    const analysis = analyze(snapshot);
    const zeroContext = { ...ctx, hourly_cost_rub: 0 };
    const plan = planForGoal(snapshot, analysis, goalFromValue('saving_rub', 200_000), 'base', zeroContext);
    expect(plan.outcome).toBe('beyond_theoretical_limit');
    const message = outcomeMessage(plan, zeroContext);
    expect(message).toContain('Ставка равна 0');
    expect(message).not.toContain('Infinity');
  });
});

describe('строка решения в «Анализе»', () => {
  it('изменение — экономия на заявку и в месяц; ожидание — доля цикла; «оставить» — причина', async () => {
    const { decisionRow } = await import('../../src/lib/analysisRow');
    const a = analyze(snapshot);
    const row = (id: string) => decisionRow(snapshot.steps.find((s) => s.step_id === id)!, a.decisions.find((d) => d.step_id === id)!, snapshot);
    expect(row('s1')).toEqual({ label: 'Правила и API', note: '−4,8 мин на заявку · 80 ч/мес', tone: 'change' });
    expect(row('s5')).toMatchObject({ label: 'Сократить ожидание', tone: 'wait' });
    expect(row('s5').note).toMatch(/^Ожидание 120 мин — 38,3 % цикла$/);
    expect(row('s4')).toEqual({ label: 'Без изменений', note: 'Только вручную по политике', tone: 'keep' });
  });
});
