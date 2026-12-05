// G1 «Цель → план»: минимальный набор рекомендованных изменений, который достигает цели,
// или доказательство, что цель недостижима. Спецификация — docs/team-plan.md, раздел G1.
//
// Почему жадный выбор оптимален: каждое изменение независимо сокращает активное время
// на свою величину, ожидание и контекст не меняются, а все виды цели растут вместе
// с суммой сокращений. Первые k кандидатов по убыванию эффекта дают наибольшую сумму
// среди всех наборов из k этапов, поэтому первый k, достигший цели, — наименьший.
import type {
  AssumptionLevel,
  Context,
  Goal,
  GoalPlan,
  GoalPlanStep,
  Issue,
  PlanForGoal,
  ProcessSnapshot,
  StepDecision,
} from '../model';
import { ASSUMPTION_LEVELS } from '../model';
import { computeKpi } from '../kpi';
import { overrideFor } from '../analysis';

const EPS = 1e-9;
const TOP_WAITS = 3;

interface Candidate {
  index: number;
  decision: StepDecision;
  reduction: number;
}

function candidates(process: ProcessSnapshot, decisions: readonly StepDecision[], level: AssumptionLevel): Candidate[] {
  const byId = new Map(decisions.map((d) => [d.step_id, d]));
  const out: Candidate[] = [];
  process.steps.forEach((s, index) => {
    const d = byId.get(s.step_id);
    if (!d || d.verdict !== 'change' || !d.effect || s.automation_policy === 'manual_only') return;
    const reduction = s.processing_min - s.processing_min * d.effect[level].processing_factor;
    if (reduction > EPS) out.push({ index, decision: d, reduction });
  });
  // По убыванию эффекта; при равенстве — в порядке этапов.
  return out.sort((a, b) => (Math.abs(a.reduction - b.reduction) > EPS ? b.reduction - a.reduction : a.index - b.index));
}

/** Нужное сокращение активного времени, мин на заявку; `null` — цель в ₽ при ставке 0. */
function requiredReduction(goal: Goal, cycle: number, context: Context): number | null {
  switch (goal.kind) {
    case 'cycle_target_min':
      return cycle - goal.value;
    case 'cycle_reduction_pct':
      return (cycle * goal.value) / 100;
    case 'labor_hours_saved':
      return (goal.value * 60) / context.monthly_volume;
    case 'saving_rub':
      return context.hourly_cost_rub > 0 ? (goal.value * 60) / (context.monthly_volume * context.hourly_cost_rub) : null;
  }
}

const sum = (xs: readonly Candidate[]) => xs.reduce((a, c) => a + c.reduction, 0);

/** Проверка цели и контекста до расчёта; интерфейс показывает эти ошибки у поля цели. */
export function validateGoal(goal: Goal, context: Context): Issue[] {
  const out: Issue[] = [];
  const err = (code: string, path: string, message: string) => out.push({ severity: 'error', code, path, message });
  if (!Number.isFinite(goal.value) || goal.value <= 0) {
    err('goal.value', '/goal/value', 'Цель должна быть положительным числом.');
  } else if (goal.kind === 'cycle_reduction_pct' && goal.value > 100) {
    err('goal.value', '/goal/value', 'Сокращение цикла задаётся в процентах: от 0 до 100.');
  }
  if (!Number.isInteger(context.monthly_volume) || context.monthly_volume < 1) {
    err('goal.context', '/context/monthly_volume', 'Объём должен быть целым числом от 1 заявки в месяц.');
  }
  if (!Number.isFinite(context.hourly_cost_rub) || context.hourly_cost_rub < 0) {
    err('goal.context', '/context/hourly_cost_rub', 'Ставка должна быть неотрицательным числом.');
  }
  return out;
}

function assertSameProcess(process: ProcessSnapshot, decisions: readonly StepDecision[], analysisProcessId: string) {
  const same =
    analysisProcessId === process.process_id &&
    decisions.length === process.steps.length &&
    decisions.every((d, i) => d.step_id === process.steps[i].step_id);
  if (!same) throw new Error('planForGoal: анализ построен для другого процесса — пересчитайте analyze() после загрузки.');
}

export const planForGoal: PlanForGoal = (process, analysis, goal, level, context) => {
  assertSameProcess(process, analysis.decisions, analysis.process_id);
  const invalid = validateGoal(goal, context);
  if (invalid.length > 0) throw new Error(`planForGoal: некорректная цель — ${invalid.map((i) => i.message).join(' ')}`);
  const asIs = computeKpi(process.steps, context);
  const limitReduction = process.steps
    .filter((s) => s.automation_policy !== 'manual_only')
    .reduce((a, s) => a + s.processing_min, 0);
  const topWaits = process.steps
    .map((s, i) => ({ step_id: s.step_id, waiting_min: s.waiting_min, i }))
    .filter((w) => w.waiting_min > 0)
    .sort((a, b) => b.waiting_min - a.waiting_min || a.i - b.i)
    .slice(0, TOP_WAITS)
    .map(({ step_id, waiting_min }) => ({ step_id, waiting_min }));

  const cands = candidates(process, analysis.decisions, level);
  const available = sum(cands);
  const required = requiredReduction(goal, asIs.cycle_minutes, context);
  const cycleGoal = goal.kind === 'cycle_target_min' || goal.kind === 'cycle_reduction_pct';
  // Меры считаются на базовом уровне — так их добавляет кнопка во вкладке «Анализ».
  const stepById = new Map(process.steps.map((s) => [s.step_id, s]));
  const waitingMeasures = analysis.decisions
    .filter((d) => d.waiting && stepById.has(d.step_id))
    .map((d) => {
      const s = stepById.get(d.step_id)!;
      return {
        step_id: d.step_id,
        measure: d.waiting!.measure,
        reduction_min: s.waiting_min - s.waiting_min * d.waiting!.effect.base.waiting_factor,
      };
    })
    .filter((w) => w.reduction_min > EPS);
  const waitingGain = waitingMeasures.reduce((a, w) => a + w.reduction_min, 0);
  const notes: string[] = [
    'План меняет только активное время. Ожидание сокращают организационные меры — отдельные гипотезы, которые человек добавляет во вкладке «Анализ».',
    'Теоретическая граница — активное время всех этапов, кроме ручных по политике, сведено к нулю; на практике контроль человека её не допустит.',
    ...(goal.kind === 'labor_hours_saved' || goal.kind === 'saving_rub'
      ? ['Ожидание не влияет на трудозатраты и стоимость: крупнейшие ожидания показаны для контекста, на эту цель они не работают.']
      : []),
  ];

  const base: Omit<GoalPlan, 'outcome' | 'required_reduction_min' | 'deficit_min' | 'steps' | 'scenario'> = {
    goal,
    level,
    context,
    available_reduction_min: available,
    theoretical_limit: { reduction_min: limitReduction, cycle_min: asIs.cycle_minutes - limitReduction },
    top_waits: topWaits,
    waiting_measures: waitingMeasures,
    achievable_with_waiting_measures: null,
    notes,
  };

  if (required === null) {
    return {
      ...base,
      outcome: 'beyond_theoretical_limit',
      required_reduction_min: Number.POSITIVE_INFINITY,
      deficit_min: Number.POSITIVE_INFINITY,
      steps: [],
      scenario: null,
      notes: [...notes, 'Ставка равна 0: экономия в рублях невозможна при любых изменениях.'],
    };
  }

  const need = Math.max(0, required);
  if (need <= available + EPS) {
    const chosen: Candidate[] = [];
    let acc = 0;
    for (const c of cands) {
      if (acc + EPS >= need) break;
      chosen.push(c);
      acc += c.reduction;
    }
    const steps: GoalPlanStep[] = chosen.map((c) => ({
      step_id: c.decision.step_id,
      technology: c.decision.technology,
      processing_reduction_min: c.reduction,
    }));
    const contextChanged =
      context.monthly_volume !== process.monthly_volume || context.hourly_cost_rub !== process.hourly_cost_rub;
    return {
      ...base,
      outcome: 'achievable',
      required_reduction_min: need,
      deficit_min: 0,
      steps,
      scenario: {
        scenario_id: `goal-${process.process_id}`,
        process_id: process.process_id,
        name: 'План под цель',
        note: 'Минимальный набор рекомендованных изменений под цель. Эффект — гипотеза, не подтверждённый результат.',
        ...(contextChanged ? { comparison_context: { ...context } } : {}),
        step_overrides: chosen
          .slice()
          .sort((a, b) => a.index - b.index)
          .map((c) => overrideFor(c.decision, level)),
      },
      notes: need === 0 ? [...notes, 'Цель уже достигнута без изменений.'] : notes,
    };
  }

  const deficit = need - available;
  // Сравниваем с базовыми рекомендациями: именно их и меры применяют кнопки во вкладке «Анализ».
  const baseAvailable = sum(candidates(process, analysis.decisions, 'base'));
  // Флаг нужен, только если базовых рекомендаций без мер не хватает.
  const withWaits = cycleGoal && waitingMeasures.length > 0 && need > baseAvailable + EPS
    ? need <= baseAvailable + waitingGain + EPS
    : null;
  const later = ASSUMPTION_LEVELS.slice(ASSUMPTION_LEVELS.indexOf(level) + 1);
  const bolder = later.find((l) => sum(candidates(process, analysis.decisions, l)) + EPS >= need);
  const outcome = bolder
    ? 'achievable_at_bolder_level'
    : need <= limitReduction + EPS
      ? 'not_by_recommendations'
      : 'beyond_theoretical_limit';
  return {
    ...base,
    outcome,
    ...(bolder ? { bolder_level: bolder } : {}),
    achievable_with_waiting_measures: withWaits,
    required_reduction_min: need,
    deficit_min: deficit,
    steps: [],
    scenario: null,
  };
};
