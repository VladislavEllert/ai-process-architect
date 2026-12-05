import { describe, expect, it } from 'vitest';
import type { AssumptionLevel, Goal, ProcessSnapshot } from '../../src/core/model';
import { isAutomated } from '../../src/core/model';
import { analyze } from '../../src/core/analysis';
import { planForGoal, validateGoal } from '../../src/core/goal';
import { compareKpi, validateScenario } from '../../src/core/scenario';
import { raw, snapshot } from './helpers';
import { randomProcess } from './generate';

const ctx = (p: ProcessSnapshot) => ({ monthly_volume: p.monthly_volume, hourly_cost_rub: p.hourly_cost_rub });
const plan = (p: ProcessSnapshot, goal: Goal, level: AssumptionLevel = 'base', context = ctx(p)) =>
  planForGoal(p, analyze(p), goal, level, context);

describe('четыре исхода на P001 (цикл 313 мин, граница 270)', () => {
  const p = snapshot(raw.P001);

  it('исход 1: цель 300 мин достижима двумя изменениями', () => {
    const g = plan(p, { kind: 'cycle_target_min', value: 300 });
    expect(g.outcome).toBe('achievable');
    expect(g.steps.map((s) => s.step_id)).toEqual(['s2', 's3']);
    expect(compareKpi(p, g.scenario!).to_be.cycle_minutes).toBeLessThanOrEqual(300 + 1e-9);
  });

  it('исход 2: цель 290 мин — только на смелом уровне', () => {
    const g = plan(p, { kind: 'cycle_target_min', value: 290 });
    expect(g.outcome).toBe('achievable_at_bolder_level');
    expect(g.bolder_level).toBe('bold');
    expect(g.scenario).toBeNull();
  });

  it('исход 3: цель 280 мин — рекомендациями нельзя, граница допускает', () => {
    const g = plan(p, { kind: 'cycle_target_min', value: 280 });
    expect(g.outcome).toBe('not_by_recommendations');
    expect(g.deficit_min).toBeGreaterThan(0);
  });

  it('исход 4: цель 240 мин — недостижимо даже на границе 270', () => {
    const g = plan(p, { kind: 'cycle_target_min', value: 240 });
    expect(g.outcome).toBe('beyond_theoretical_limit');
    expect(g.theoretical_limit.cycle_min).toBe(270);
    expect(g.required_reduction_min).toBe(73);
    expect(g.top_waits[0]).toEqual({ step_id: 's5', waiting_min: 120 });
  });

  it('P002: граница — сокращение цикла не больше 21,03% (680 → 537)', () => {
    const q = snapshot(raw.P002);
    const g = plan(q, { kind: 'cycle_reduction_pct', value: 25 });
    expect(g.theoretical_limit.cycle_min).toBe(537);
    expect(g.outcome).toBe('beyond_theoretical_limit');
    expect(g.top_waits[0]).toEqual({ step_id: 's4', waiting_min: 480 });
  });

  it('цель уже достигнута — пустой план', () => {
    const g = plan(p, { kind: 'cycle_target_min', value: 400 });
    expect(g.outcome).toBe('achievable');
    expect(g.steps).toEqual([]);
  });
});

describe('цели в часах и рублях', () => {
  const p = snapshot(raw.P001);

  it('экономия 200 000 ₽/мес при 1000 заявках и 1200 ₽/ч = 10 мин на заявку', () => {
    const g = plan(p, { kind: 'saving_rub', value: 200000 });
    expect(g.required_reduction_min).toBeCloseTo(10, 9);
    expect(g.outcome).toBe('achievable');
    expect(compareKpi(p, g.scenario!).delta.gross_labor_saving_rub_per_month).toBeGreaterThanOrEqual(200000 - 0.01);
  });

  it('трудозатраты: 300 ч/мес', () => {
    const g = plan(p, { kind: 'labor_hours_saved', value: 300 });
    expect(g.outcome).toBe('achievable');
    expect(compareKpi(p, g.scenario!).delta.monthly_labor_hours_saved).toBeGreaterThanOrEqual(300 - 0.01);
  });

  it('ставка 0: цель в рублях недостижима', () => {
    const g = plan(p, { kind: 'saving_rub', value: 1 }, 'base', { monthly_volume: 1000, hourly_cost_rub: 0 });
    expect(g.outcome).toBe('beyond_theoretical_limit');
    expect(g.notes.join(' ')).toMatch(/Ставка равна 0/);
  });

  it('изменённый контекст попадает в сценарий плана', () => {
    const g = plan(p, { kind: 'labor_hours_saved', value: 100 }, 'base', { monthly_volume: 2000, hourly_cost_rub: 1200 });
    expect(g.scenario!.comparison_context).toEqual({ monthly_volume: 2000, hourly_cost_rub: 1200 });
  });
});

describe('свойства', () => {
  it('осторожно ≤ базово ≤ смело', () => {
    const p = snapshot(raw.P001);
    const a = (l: AssumptionLevel) => plan(p, { kind: 'cycle_target_min', value: 1 }, l).available_reduction_min;
    expect(a('cautious')).toBeLessThanOrEqual(a('base'));
    expect(a('base')).toBeLessThanOrEqual(a('bold'));
  });

  it('детерминизм', () => {
    const p = snapshot(raw.P001);
    expect(plan(p, { kind: 'cycle_target_min', value: 300 })).toEqual(plan(p, { kind: 'cycle_target_min', value: 300 }));
  });

  it('на 600 процессах: исходы соответствуют определениям, план достигает цели и минимален', () => {
    const seen = { achievable: 0, achievable_at_bolder_level: 0, not_by_recommendations: 0, beyond_theoretical_limit: 0 };
    let nonTrivial = 0;
    const levels = ['cautious', 'base', 'bold'] as const;
    for (let seed = 1; seed <= 600; seed++) {
      const p = snapshot(randomProcess(seed, 10));
      const a = analyze(p);
      const level = levels[seed % 3];
      const asIs = compareKpi(p, { scenario_id: 'e', process_id: p.process_id, name: 'e', step_overrides: [] }).as_is;
      const reductionsAt = (l: AssumptionLevel) =>
        p.steps
          .map((s, i) => ({ s, d: a.decisions[i] }))
          .filter((x) => x.d.verdict === 'change' && x.d.effect)
          .map((x) => x.s.processing_min - x.s.processing_min * x.d.effect![l].processing_factor)
          .filter((r) => r > 1e-9);
      const limit = p.steps.filter((s) => s.automation_policy !== 'manual_only').reduce((x, s) => x + s.processing_min, 0);
      const need = ((seed * 7919) % 1000) / 1000 * limit * 1.3 + 1e-3;
      const target = asIs.cycle_minutes - need;
      if (target <= 0) continue;
      const g = planForGoal(p, a, { kind: 'cycle_target_min', value: target }, level, ctx(p));
      seen[g.outcome]++;
      const sum = (xs: number[]) => xs.reduce((x, y) => x + y, 0);
      const avail = sum(reductionsAt(level));
      const boldAvail = sum(reductionsAt('bold'));
      expect(g.outcome === 'beyond_theoretical_limit', `seed ${seed}`).toBe(need > limit + 1e-9);
      if (g.outcome === 'not_by_recommendations') expect(need).toBeGreaterThan(boldAvail);
      if (g.outcome === 'achievable_at_bolder_level') expect(need).toBeGreaterThan(avail);
      if (g.outcome !== 'achievable') continue;
      expect(need).toBeLessThanOrEqual(avail + 1e-9);
      expect(validateScenario(p, g.scenario!).filter((i) => i.severity === 'error'), `seed ${seed}`).toEqual([]);
      const c = compareKpi(p, g.scenario!);
      expect(c.to_be.cycle_minutes, `seed ${seed}`).toBeLessThanOrEqual(target + 1e-6);
      expect(c.to_be.waiting_minutes).toBe(c.as_is.waiting_minutes);
      for (const o of g.scenario!.step_overrides) {
        const step = p.steps.find((s) => s.step_id === o.step_id)!;
        expect(step.automation_policy === 'manual_only' && isAutomated(o.technology)).toBe(false);
      }
      const rs = reductionsAt(level);
      let best = Infinity;
      for (let mask = 0; mask < 1 << rs.length; mask++) {
        let s = 0;
        let k = 0;
        for (let i = 0; i < rs.length; i++) if (mask & (1 << i)) { s += rs[i]; k++; }
        if (s + 1e-9 >= g.required_reduction_min && k < best) best = k;
      }
      expect(g.steps.length, `seed ${seed}`).toBe(best);
      if (g.steps.length >= 2) nonTrivial++;
    }
    for (const k of Object.keys(seen) as (keyof typeof seen)[]) expect(seen[k], k).toBeGreaterThan(5);
    expect(nonTrivial).toBeGreaterThan(20);
  });
});

describe('проверка входа', () => {
  const p = snapshot(raw.P001);

  it('некорректная цель и контекст — понятные ошибки, расчёт не запускается', () => {
    const c = ctx(p);
    expect(validateGoal({ kind: 'labor_hours_saved', value: -100 }, c)[0].code).toBe('goal.value');
    expect(validateGoal({ kind: 'cycle_reduction_pct', value: 150 }, c)[0].message).toMatch(/0 до 100/);
    expect(validateGoal({ kind: 'cycle_target_min', value: Number.NaN }, c)).toHaveLength(1);
    expect(validateGoal({ kind: 'saving_rub', value: 1 }, { monthly_volume: 0, hourly_cost_rub: 1 })[0].code).toBe('goal.context');
    expect(validateGoal({ kind: 'cycle_target_min', value: 300 }, c)).toEqual([]);
    expect(() => plan(p, { kind: 'labor_hours_saved', value: -1 })).toThrow();
  });

  it('анализ другого процесса отвергается', () => {
    const q = snapshot(raw.P002);
    expect(() => planForGoal(q, analyze(p), { kind: 'cycle_target_min', value: 600 }, 'base', ctx(q))).toThrow(/другого процесса/);
  });

  it('для целей в часах и рублях — пометка, что ожидание на них не влияет', () => {
    expect(plan(p, { kind: 'labor_hours_saved', value: 10 }).notes.join(' ')).toMatch(/Ожидание не влияет/);
    expect(plan(p, { kind: 'cycle_target_min', value: 300 }).notes.join(' ')).not.toMatch(/Ожидание не влияет/);
  });
});
