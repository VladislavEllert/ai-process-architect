// Правила по итогам QA-сессии Альфа-Банка 05.12: меры против ожидания, подсказки человеку,
// простейшее достаточное решение, пороги существенности без минут на заявку.
import { describe, expect, it } from 'vitest';
import type { Process } from '../../src/core/model';
import { analyze, applyScenario, carryWaiting, hasErrors, hasOtherWaiting, hasWaitingMeasure, planForGoal, resolveContext, validateScenario, withOverride, withWaitingMeasure } from '../../src/core';
import { speedupText } from '../../src/lib/format';
import { raw, scenario, snapshot } from './helpers';

const one = (step: Partial<Process['steps'][number]>, extra: Partial<Process> = {}): Process => ({
  process_id: 'T', name: 'Тест', monthly_volume: 1000, hourly_cost_rub: 1000,
  steps: [{ step_id: 'a', name: 'A', role: 'Оператор', action_type: 'data_entry', processing_min: 10, waiting_min: 0, automation_policy: 'allow', next_steps: [], ...step }],
  ...extra,
});

describe('пороги существенности', () => {
  it('массовый процесс: меньше минуты на заявку, но сотни часов в месяц — рекомендация есть', () => {
    const d = analyze(snapshot(one({ processing_min: 1.5 }, { monthly_volume: 120_000 }))).decisions[0];
    expect(d).toMatchObject({ verdict: 'change', technology: 'rules_api' });
  });

  it('мало часов в месяц — по-прежнему «ниже порога», минуты на заявку в причинах не упоминаются', () => {
    const d = analyze(snapshot(one({ processing_min: 600 }, { monthly_volume: 1 }))).decisions[0];
    expect(d.verdict).toBe('keep');
    expect(d.rationale).toMatch(/ч\/мес меньше 8 ч\/мес/);
    expect(d.rationale).not.toMatch(/на заявку меньше/);
  });
});

describe('меры против ожидания', () => {
  const p1 = snapshot(raw.P001);
  const a1 = analyze(p1);

  it('мера есть только у узкого места ожидания и подобрана по типу действия', () => {
    expect(a1.decisions.filter((d) => d.waiting).map((d) => d.step_id)).toEqual(['s5']);
    const s5 = a1.decisions.find((d) => d.step_id === 's5')!;
    expect(s5.waiting!.measure).toMatch(/согласован/i);
    expect(s5.waiting!.effect.base.assumption).toMatch(/не следствие автоматизации/);
  });

  it('рекомендованный сценарий ожидание не меняет', () => {
    for (const o of a1.recommended.step_overrides) {
      expect(o.waiting_factor).toBeUndefined();
      expect(o.waiting_min).toBeUndefined();
    }
  });

  it('добавленная мера на manual_only проходит проверку и меняет только ожидание', () => {
    const s5 = a1.decisions.find((d) => d.step_id === 's5')!;
    const sc = withOverride(scenario('P001', []), withWaitingMeasure(undefined, s5, 'base'), 's5');
    expect(hasErrors(validateScenario(p1, sc))).toBe(false);
    expect(sc.step_overrides[0].technology).toBe('manual');
    const step = applyScenario(p1, sc).steps.find((s) => s.step_id === 's5')!;
    expect(step.processing_min).toBe(10);
    expect(step.waiting_min).toBeCloseTo(72);
  });

  it('мера сохраняет технологию и активное время существующего изменения, прямое ожидание заменяет множителем', () => {
    const p = snapshot(one({ processing_min: 20, waiting_min: 300 }));
    const d = analyze(p).decisions[0];
    expect(d.verdict).toBe('change');
    const current = { step_id: 'a', technology: 'rules_api' as const, rationale: 'r', processing_factor: 0.4, processing_assumption: 'x', waiting_min: 10, waiting_assumption: 'y' };
    const o = withWaitingMeasure(current, d, 'bold');
    expect(o).toMatchObject({ technology: 'rules_api', processing_factor: 0.4, waiting_factor: d.waiting!.effect.bold.waiting_factor });
    expect(o.waiting_min).toBeUndefined();
    expect(hasErrors(validateScenario(p, scenario('T', [o])))).toBe(false);
  });

  it('без узкого места мера не предлагается и добавить её нельзя', () => {
    const d = a1.decisions.find((x) => x.step_id === 's1')!;
    expect(d.waiting).toBeUndefined();
    expect(() => withWaitingMeasure(undefined, d)).toThrow();
  });
});

describe('подсказки человеку', () => {
  it('ручные этапы получают конкретные подсказки, автоматизируемые — нет', () => {
    const a = analyze(snapshot(raw.P001));
    const by = Object.fromEntries(a.decisions.map((d) => [d.step_id, d]));
    expect(by.s4.human_support?.length).toBeGreaterThan(0);
    expect(by.s5.human_support?.join(' ')).toMatch(/досье/);
    expect(by.s1.human_support).toBeUndefined();
  });
});

describe('простейшее достаточное решение', () => {
  it('правила — низкая сложность, LLM — высокая, и это сказано в обосновании', () => {
    const a = analyze(snapshot(raw.P002));
    const by = Object.fromEntries(a.decisions.map((d) => [d.step_id, d]));
    expect(by.s1.complexity).toBe('low');
    expect(by.s1.rationale).toMatch(/Самое простое достаточное решение/);
    expect(by.s3.complexity).toBe('high');
    expect(by.s3.rationale).toMatch(/более простые/);
  });
});

describe('Цель → план с мерами по ожиданию', () => {
  it('P001: меры по ожиданию считаются на базовом уровне; цикл 200 мин не достижим и с ними', () => {
    const p = snapshot(raw.P001);
    const a = analyze(p);
    const plan = planForGoal(p, a, { kind: 'cycle_target_min', value: 200 }, 'base', resolveContext(p));
    expect(plan.outcome).not.toBe('achievable');
    expect(plan.waiting_measures).toEqual([{ step_id: 's5', measure: expect.any(String), reduction_min: expect.closeTo(48, 6) }]);
    // Нужно 113 мин, базовые рекомендации дают 22,2, мера — 48: не хватает.
    expect(plan.achievable_with_waiting_measures).toBe(false);
  });

  it('P001: −20 % цикла недостижимо рекомендациями, но достижимо с мерой по ожиданию', () => {
    const p = snapshot(raw.P001);
    const plan = planForGoal(p, analyze(p), { kind: 'cycle_reduction_pct', value: 20 }, 'base', resolveContext(p));
    expect(plan.outcome).not.toBe('achievable');
    expect(plan.achievable_with_waiting_measures).toBe(true);
  });

  it('если базовых рекомендаций хватает, меры по ожиданию не предлагаются', () => {
    // P001, 295 мин на осторожном уровне: исход «достижимо на базовом», мера не нужна.
    const p = snapshot(raw.P001);
    const plan = planForGoal(p, analyze(p), { kind: 'cycle_target_min', value: 295 }, 'cautious', resolveContext(p));
    expect(plan.outcome).toBe('achievable_at_bolder_level');
    expect(plan.achievable_with_waiting_measures).toBeNull();
  });

  it('цель по трудозатратам: ожидание не помогает, флаг не выставляется', () => {
    const p = snapshot(raw.P001);
    const plan = planForGoal(p, analyze(p), { kind: 'labor_hours_saved', value: 100000 }, 'base', resolveContext(p));
    expect(plan.achievable_with_waiting_measures).toBeNull();
  });

  it('достижимая цель — флаг не нужен', () => {
    const p = snapshot(raw.P001);
    const plan = planForGoal(p, analyze(p), { kind: 'cycle_reduction_pct', value: 1 }, 'base', resolveContext(p));
    expect(plan.outcome).toBe('achievable');
    expect(plan.achievable_with_waiting_measures).toBeNull();
  });
});

describe('после ревью: мера по ожиданию в сценарии', () => {
  const p = snapshot(one({ processing_min: 20, waiting_min: 300 }));
  const d = analyze(p).decisions[0];

  it('без изменения этапа мера меняет только ожидание и не включает автоматизацию', () => {
    const o = withWaitingMeasure(undefined, d);
    expect(o).toMatchObject({ technology: 'manual', waiting_factor: d.waiting!.effect.base.waiting_factor });
    expect(o.processing_factor).toBeUndefined();
    expect(o.processing_min).toBeUndefined();
    expect(hasErrors(validateScenario(p, scenario('T', [o])))).toBe(false);
    const step = applyScenario(p, scenario('T', [o])).steps[0];
    expect(step.processing_min).toBe(20);
  });

  it('после «Применить рекомендации» у такого этапа появляется автоматизация, мера остаётся', () => {
    const [next] = carryWaiting(analyze(p).recommended.step_overrides, [withWaitingMeasure(undefined, d)]);
    expect(next).toMatchObject({ technology: 'rules_api', processing_factor: 0.4, waiting_factor: d.waiting!.effect.base.waiting_factor });
  });

  it('«добавлено» — только точная мера; чужое допущение об ожидании распознаётся', () => {
    const added = withWaitingMeasure(undefined, d);
    expect(hasWaitingMeasure(added, d)).toBe(true);
    expect(hasOtherWaiting(added, d)).toBe(false);
    const own = { ...added, waiting_factor: 0.9, waiting_assumption: 'своё' };
    expect(hasWaitingMeasure(own, d)).toBe(false);
    expect(hasOtherWaiting(own, d)).toBe(true);
    expect(hasOtherWaiting({ step_id: 'a', technology: 'manual', rationale: 'r' }, d)).toBe(false);
  });

  it('«Применить рекомендации» переносит меры по ожиданию и не трогает остальное', () => {
    const a = analyze(snapshot(raw.P001));
    const s5 = a.decisions.find((x) => x.step_id === 's5')!;
    const existing = [withWaitingMeasure(undefined, s5)];
    const next = carryWaiting(a.recommended.step_overrides, existing);
    expect(next.find((o) => o.step_id === 's5')).toEqual(existing[0]);
    expect(next.filter((o) => o.waiting_factor !== undefined)).toHaveLength(1);
  });
});

describe('кратность', () => {
  it('склоняет «раз/раза»', () => {
    expect(speedupText(0.2)).toBe('в 5 раз быстрее');
    expect(speedupText(0.5)).toBe('в 2 раза быстрее');
    expect(speedupText(0.4)).toBe('в 2,5 раза быстрее');
    expect(speedupText(1)).toBe('');
    expect(speedupText(0.97)).toBe('');
  });
});

describe('после ревью алгоритма 06.12', () => {
  const steps = (n: number, min: number): Process['steps'] => Array.from({ length: n }, (_, i) => ({
    step_id: `x${i}`, name: `Этап ${i}`, role: 'Оператор', action_type: 'data_entry' as const,
    processing_min: min, waiting_min: 0, automation_policy: 'allow' as const, next_steps: i < n - 1 ? [`x${i + 1}`] : [],
  }));

  it('длинный процесс: 30 равных этапов по 3 мин при 1000 заявках — улучшать, а не «оставить как есть»', () => {
    const a = analyze(snapshot({ process_id: 'L', name: 'Длинный', monthly_volume: 1000, hourly_cost_rub: 1000, steps: steps(30, 3) }));
    expect(a.verdict).toBe('improve');
    expect(a.decisions.every((d) => d.verdict === 'change')).toBe(true);
  });

  it('массовый процесс: малая доля этапа не отсекает сотни часов в месяц', () => {
    const p: Process = {
      process_id: 'M', name: 'Массовый', monthly_volume: 100_000, hourly_cost_rub: 1000,
      steps: [
        { step_id: 'a', name: 'A', role: 'Оператор', action_type: 'data_entry', processing_min: 1, waiting_min: 0, automation_policy: 'allow', next_steps: ['b'] },
        { step_id: 'b', name: 'B', role: 'Эксперт', action_type: 'expert_judgment', processing_min: 300, waiting_min: 0, automation_policy: 'manual_only', next_steps: [] },
      ],
    };
    // Экономия 0,6 мин — 0,2 % активного времени, но 1 000 ч/мес.
    expect(analyze(snapshot(p)).decisions[0]).toMatchObject({ verdict: 'change', technology: 'rules_api' });
  });

  it('manual_only и «Сервис»: экономия от автоматизации не показывается и не отмечена как пройденный порог', () => {
    for (const step of [
      { action_type: 'document_analysis' as const, automation_policy: 'manual_only' as const },
      { role: 'Сервис', action_type: 'data_entry' as const },
    ]) {
      const d = analyze(snapshot(one({ processing_min: 20, ...step }))).decisions[0];
      for (const id of ['saving_min', 'saving_hours', 'saving_share']) {
        const sig = d.signals.find((x) => x.id === id)!;
        expect(sig.value).toBe(0);
        expect(sig.triggered).toBe(false);
      }
    }
  });

  it('manual_only: в подсказках человеку нет ML, которую запрещает политика', () => {
    const s4 = analyze(snapshot(raw.P001)).decisions.find((d) => d.step_id === 's4')!;
    expect(s4.human_support!.length).toBeGreaterThan(0);
    expect(s4.human_support!.join(' ')).not.toMatch(/ML/);
  });
});
