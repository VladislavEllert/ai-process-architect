import type {
  Analysis,
  AssumptionLevel,
  Context,
  Goal,
  GoalPlan,
  Issue,
  ProcessSnapshot,
} from '../core/model';
import { ASSUMPTION_LEVELS } from '../core/model';
import { planForGoal, validateGoal } from '../core';
import { LEVEL_LABEL, type GoalKind } from './labels';
import { safeMinutes } from './format';

export function goalFromValue(kind: GoalKind, value: number): Goal {
  return { kind, value } as Goal;
}

export interface GoalInput {
  goal: Goal | null;
  issues: Issue[];
}

/** Разбор поля цели + проверка ядром. Пустое/некорректное значение не передаётся в planForGoal. */
export function goalInput(kind: GoalKind, text: string, context: Context): GoalInput {
  const clean = text.trim().replace(/\s+/g, '').replace(',', '.');
  if (clean === '') {
    return {
      goal: null,
      issues: [{ severity: 'error', code: 'goal.empty', path: '/goal/value', message: 'Укажите значение цели.' }],
    };
  }
  const value = Number(clean);
  if (!Number.isFinite(value)) {
    return {
      goal: null,
      issues: [{ severity: 'error', code: 'goal.number', path: '/goal/value', message: 'Цель должна быть числом.' }],
    };
  }
  const goal = goalFromValue(kind, value);
  return { goal, issues: validateGoal(goal, context) };
}

export interface LevelPlan {
  level: AssumptionLevel;
  plan?: GoalPlan;
  error?: string;
}

/** Три уровня — только вызовы ядра planForGoal, без собственного алгоритма. */
export function plansForLevels(
  process: ProcessSnapshot,
  analysis: Analysis,
  goal: Goal,
  context: Context,
): LevelPlan[] {
  return ASSUMPTION_LEVELS.map((level) => {
    try {
      return { level, plan: planForGoal(process, analysis, goal, level, context) };
    } catch (error) {
      return { level, error: error instanceof Error ? error.message : String(error) };
    }
  });
}

export function outcomeMessage(plan: GoalPlan, context: Context): string {
  if (plan.goal.kind === 'saving_rub' && context.hourly_cost_rub === 0) {
    return 'Ставка равна 0 ₽/ч: экономия в рублях невозможна при любых изменениях параметров. Задайте ставку в условиях сравнения To-Be или выберите другую цель.';
  }
  const level = LEVEL_LABEL[plan.level];
  switch (plan.outcome) {
    case 'achievable': {
      if (plan.required_reduction_min <= 0) {
        return `Цель уже достигнута на уровне «${level}» без изменений. План пуст.`;
      }
      const count = plan.steps.length;
      const noun = count === 1 ? 'изменение' : count >= 2 && count <= 4 ? 'изменения' : 'изменений';
      return `Цель достижима на уровне «${level}»: нужно сократить ${safeMinutes(plan.required_reduction_min)} активного времени на заявку. Минимальный план — ${count} ${noun}.`;
    }
    case 'achievable_at_bolder_level':
      return `На уровне «${level}» не хватает ${safeMinutes(plan.deficit_min)}. Рекомендованные изменения достигают цели на более смелом уровне «${
        plan.bolder_level ? LEVEL_LABEL[plan.bolder_level] : '—'
      }» — переключите уровень и примените план.`;
    case 'not_by_recommendations':
      return `Рекомендованными изменениями цель недостижима ни на одном уровне: не хватает ${safeMinutes(plan.deficit_min)} активного времени. Теоретическая граница допускает цикл ${safeMinutes(plan.theoretical_limit.cycle_min)} — нужны другие технологии или организационные изменения.`;
    case 'beyond_theoretical_limit':
      return `Цель недостижима даже на теоретической границе: минимальный цикл — ${safeMinutes(plan.theoretical_limit.cycle_min)}. Рекомендованные изменения дают ${safeMinutes(plan.available_reduction_min)} из ${safeMinutes(plan.required_reduction_min)} нужных минут; до плана не хватает ${safeMinutes(plan.deficit_min)}.`;
  }
}

export function goalContextNote(plan: GoalPlan): string {
  if (plan.goal.kind === 'labor_hours_saved' || plan.goal.kind === 'saving_rub') {
    return 'Ожидание не влияет на трудозатраты и стоимость: цель считается по активному времени, крупнейшие ожидания показаны только для контекста.';
  }
  return 'Цель по циклу включает ожидание, но план меняет только активное время. Сокращение ожидания — отдельная гипотеза человека в редакторе To-Be.';
}
