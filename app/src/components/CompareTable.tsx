import type { Comparison, ProcessSnapshot, Scenario } from '../core/model';
import { formatHours, formatMinutes, formatPercent, formatRub, reductionPercent } from '../core';
import { formatContext, plural, signedHours, signedMinutes, signedPercent, signedRub } from '../lib/format';

interface CompareTableProps {
  process: ProcessSnapshot;
  comparison: Comparison;
  scenario: Scenario;
}

interface Row {
  key: string;
  label: string;
  hint: string;
  asIs: string;
  toBe: string;
  delta: number;
  deltaText: string;
  percent: number | null;
}

export function CompareTable({ process, comparison, scenario }: CompareTableProps) {
  const { as_is: asIs, to_be: toBe, delta } = comparison;
  const rows: Row[] = [
    {
      key: 'active',
      label: 'Активное время',
      hint: 'мин на заявку',
      asIs: formatMinutes(asIs.active_minutes),
      toBe: formatMinutes(toBe.active_minutes),
      delta: delta.active_saved_per_case_min,
      deltaText: signedMinutes(delta.active_saved_per_case_min),
      percent: delta.active_reduction_percent,
    },
    {
      key: 'waiting',
      label: 'Ожидание',
      hint: 'мин на заявку',
      asIs: formatMinutes(asIs.waiting_minutes),
      toBe: formatMinutes(toBe.waiting_minutes),
      delta: delta.waiting_saved_per_case_min,
      deltaText: signedMinutes(delta.waiting_saved_per_case_min),
      percent: reductionPercent(asIs.waiting_minutes, toBe.waiting_minutes),
    },
    {
      key: 'cycle',
      label: 'Полный цикл',
      hint: 'работа + ожидание',
      asIs: formatMinutes(asIs.cycle_minutes),
      toBe: formatMinutes(toBe.cycle_minutes),
      delta: delta.cycle_saved_per_case_min,
      deltaText: signedMinutes(delta.cycle_saved_per_case_min),
      percent: delta.cycle_reduction_percent,
    },
    {
      key: 'hours',
      label: 'Трудозатраты',
      hint: 'ч/мес',
      asIs: formatHours(asIs.monthly_labor_hours),
      toBe: formatHours(toBe.monthly_labor_hours),
      delta: delta.monthly_labor_hours_saved,
      deltaText: signedHours(delta.monthly_labor_hours_saved),
      percent: reductionPercent(asIs.monthly_labor_hours, toBe.monthly_labor_hours),
    },
    {
      key: 'cost',
      label: 'Стоимость труда',
      hint: '₽/мес, валовая',
      asIs: formatRub(asIs.monthly_labor_cost_rub),
      toBe: formatRub(toBe.monthly_labor_cost_rub),
      delta: delta.gross_labor_saving_rub_per_month,
      deltaText: signedRub(delta.gross_labor_saving_rub_per_month),
      percent: reductionPercent(asIs.monthly_labor_cost_rub, toBe.monthly_labor_cost_rub),
    },
  ];

  return (
    <section className="compare-card panel" id="tobe-compare" aria-label="Сравнение As-Is и To-Be" data-testid="tobe-compare">
      <div className="compare-head">
        <div>
          <div className="eyebrow">Сравнение</div>
          <h2 className="compare-title">As-Is <span className="compare-arrow">→</span> To-Be</h2>
        </div>
        <div className="compare-meta">
          <span className="badge">As-Is — база</span>
          <span className="muted">{formatContext(comparison.context.monthly_volume, comparison.context.hourly_cost_rub)}</span>
          {comparison.context_overridden && <span className="badge badge-warn">контекст изменён</span>}
          <span className="muted">исходно: {formatContext(process.monthly_volume, process.hourly_cost_rub)}</span>
        </div>
      </div>

      <div className="compare-table-wrap">
        <table className="compare-table">
          <caption className="sr-only">Показатели As-Is, To-Be, эффект и процент изменения</caption>
          <thead>
            <tr>
              <th scope="col" className="metric-col">Показатель</th>
              <th scope="col" className="base-col">As-Is</th>
              <th scope="col">To-Be</th>
              <th scope="col">Эффект</th>
              <th scope="col">Изменение</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.key} data-testid={`cmp-row-${row.key}`}>
                <th scope="row">
                  <span className="metric-label">{row.label}</span>
                  <span className="metric-hint">{row.hint}</span>
                </th>
                <td className="base-col" data-testid={`cmp-${row.key}-as-is`} title={row.asIs}>{row.asIs}</td>
                <td data-testid={`cmp-${row.key}-to-be`} title={row.toBe}>{row.toBe}</td>
                <td className={row.delta > 0 ? 'delta-cell is-positive' : row.delta < 0 ? 'delta-cell is-negative' : 'delta-cell'} data-testid={`cmp-${row.key}-delta`} title={row.deltaText}>
                  {row.deltaText}
                </td>
                <td className={row.percent === null ? 'pct-cell muted' : row.percent > 0 ? 'pct-cell is-positive' : row.percent < 0 ? 'pct-cell is-negative' : 'pct-cell'} data-testid={`cmp-${row.key}-pct`}>
                  {row.percent === null ? 'не определён' : signedPercent(row.percent)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="compare-foot">
        <span>Эффект = As-Is − To-Be. Положительное значение — высвобожденное время или условная экономия.</span>
        <span>{scenario.step_overrides.length} {plural(scenario.step_overrides.length, 'этап', 'этапа', 'этапов')} в сценарии · {formatPercent(delta.active_reduction_percent)} активного времени</span>
      </div>
    </section>
  );
}
