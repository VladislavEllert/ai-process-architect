import type { Comparison } from '../core/model';
import { formatHours, formatMinutes, formatRub, reductionPercent } from '../core';
import { signedHours, signedMinutes, signedPercent, signedRub } from '../lib/format';

interface CompareTableProps {
  comparison: Comparison;
}

interface Row {
  key: string;
  label: string;
  hint: string;
  asIs: string;
  toBe: string;
  /** Saving as defined by the rules: As-Is − To-Be, positive is better. */
  saving: number;
  change: string;
  percent: number | null;
}

/** As-Is → To-Be on one row of cards. Shown values are changes of the metric (To-Be − As-Is). */
export function CompareTable({ comparison }: CompareTableProps) {
  const { as_is: asIs, to_be: toBe, delta } = comparison;
  const rows: Row[] = [
    {
      key: 'active',
      label: 'Активное время',
      hint: 'Минуты работы на одну заявку',
      asIs: formatMinutes(asIs.active_minutes),
      toBe: formatMinutes(toBe.active_minutes),
      saving: delta.active_saved_per_case_min,
      change: signedMinutes(-delta.active_saved_per_case_min),
      percent: delta.active_reduction_percent,
    },
    {
      key: 'waiting',
      label: 'Ожидание',
      hint: 'Минуты ожидания на одну заявку; в стоимость не входит',
      asIs: formatMinutes(asIs.waiting_minutes),
      toBe: formatMinutes(toBe.waiting_minutes),
      saving: delta.waiting_saved_per_case_min,
      change: signedMinutes(-delta.waiting_saved_per_case_min),
      percent: reductionPercent(asIs.waiting_minutes, toBe.waiting_minutes),
    },
    {
      key: 'cycle',
      label: 'Полный цикл',
      hint: 'Активное время + ожидание',
      asIs: formatMinutes(asIs.cycle_minutes),
      toBe: formatMinutes(toBe.cycle_minutes),
      saving: delta.cycle_saved_per_case_min,
      change: signedMinutes(-delta.cycle_saved_per_case_min),
      percent: delta.cycle_reduction_percent,
    },
    {
      key: 'hours',
      label: 'Трудозатраты в месяц',
      hint: 'Объём × активное время / 60',
      asIs: formatHours(asIs.monthly_labor_hours),
      toBe: formatHours(toBe.monthly_labor_hours),
      saving: delta.monthly_labor_hours_saved,
      change: signedHours(-delta.monthly_labor_hours_saved),
      percent: reductionPercent(asIs.monthly_labor_hours, toBe.monthly_labor_hours),
    },
    {
      key: 'cost',
      label: 'Стоимость труда в месяц',
      hint: 'Часы × ставка; валовая оценка без затрат на внедрение',
      asIs: formatRub(asIs.monthly_labor_cost_rub),
      toBe: formatRub(toBe.monthly_labor_cost_rub),
      saving: delta.gross_labor_saving_rub_per_month,
      change: signedRub(-delta.gross_labor_saving_rub_per_month),
      percent: reductionPercent(asIs.monthly_labor_cost_rub, toBe.monthly_labor_cost_rub),
    },
  ];

  return (
    <section
      className="metric-grid"
      id="tobe-compare"
      tabIndex={-1}
      aria-label="Сравнение As-Is и To-Be"
      title="Эффект To-Be — сценарная гипотеза, а не измеренный результат"
      data-testid="tobe-compare"
    >
      {rows.map((row) => {
        const tone = row.saving > 0 ? ' is-better' : row.saving < 0 ? ' is-worse' : '';
        return (
          <div key={row.key} className="metric" title={row.hint} data-testid={`cmp-row-${row.key}`}>
            <span className="metric-label">{row.label}</span>
            <span className="metric-value" data-testid={`cmp-${row.key}-to-be`}>{row.toBe}</span>
            {row.saving === 0 ? (
              <span className="metric-foot">
                без изменений
                <span className="sr-only">
                  <span data-testid={`cmp-${row.key}-delta`}>{row.change}</span>, было <span data-testid={`cmp-${row.key}-as-is`}>{row.asIs}</span>
                </span>
              </span>
            ) : (
              <span className="metric-foot">
                <span className={`delta${tone}`}>
                  <span data-testid={`cmp-${row.key}-delta`}>{row.change}</span>
                  {row.percent !== null && (
                    <span data-testid={`cmp-${row.key}-pct`}>{signedPercent(-row.percent)}</span>
                  )}
                </span>
                <span>было <span data-testid={`cmp-${row.key}-as-is`}>{row.asIs}</span></span>
              </span>
            )}
          </div>
        );
      })}
      <p className="metric-note" data-testid="tobe-disclaimer">
        Сценарная оценка. Экономия труда без учёта затрат на внедрение
      </p>
    </section>
  );
}
