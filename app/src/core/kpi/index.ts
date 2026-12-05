// KPI строго по CALCULATION_RULES.md: суммы без промежуточного округления.
import type { ComputeKpi, Context, Delta, Metrics, ProcessSnapshot, Scenario } from '../model';

export const computeKpi: ComputeKpi = (steps, context) => {
  let active = 0;
  let waiting = 0;
  for (const s of steps) {
    active += s.processing_min;
    waiting += s.waiting_min;
  }
  const hours = (context.monthly_volume * active) / 60;
  return {
    active_minutes: active,
    waiting_minutes: waiting,
    cycle_minutes: active + waiting,
    monthly_labor_hours: hours,
    monthly_labor_cost_rub: hours * context.hourly_cost_rub,
  };
};

/** Процент сокращения; `null`, если база равна нулю. */
export const reductionPercent = (base: number, value: number): number | null =>
  base > 0 ? ((base - value) / base) * 100 : null;

/** Эффект = As-Is − To-Be; отрицательное значение — ухудшение. */
export const computeDelta = (asIs: Metrics, toBe: Metrics): Delta => ({
  active_saved_per_case_min: asIs.active_minutes - toBe.active_minutes,
  waiting_saved_per_case_min: asIs.waiting_minutes - toBe.waiting_minutes,
  cycle_saved_per_case_min: asIs.cycle_minutes - toBe.cycle_minutes,
  monthly_labor_hours_saved: asIs.monthly_labor_hours - toBe.monthly_labor_hours,
  gross_labor_saving_rub_per_month: asIs.monthly_labor_cost_rub - toBe.monthly_labor_cost_rub,
  active_reduction_percent: reductionPercent(asIs.active_minutes, toBe.active_minutes),
  cycle_reduction_percent: reductionPercent(asIs.cycle_minutes, toBe.cycle_minutes),
});

/** Контекст сравнения: поле из `comparison_context`, иначе из As-Is. Действует на оба состояния. */
export const resolveContext = (process: ProcessSnapshot, scenario?: Scenario): Context => ({
  monthly_volume: scenario?.comparison_context?.monthly_volume ?? process.monthly_volume,
  hourly_cost_rub: scenario?.comparison_context?.hourly_cost_rub ?? process.hourly_cost_rub,
});

export const isContextOverridden = (process: ProcessSnapshot, context: Context): boolean =>
  context.monthly_volume !== process.monthly_volume ||
  context.hourly_cost_rub !== process.hourly_cost_rub;
