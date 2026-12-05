import type { Context, Metrics } from '../core/model';
import { formatHours, formatMinutes, formatRub } from '../core';
import { formatContext } from '../lib/format';

interface KpiStripProps {
  metrics: Metrics;
  context: Context;
  original?: boolean;
}

export function KpiStrip({ metrics, context, original = false }: KpiStripProps) {
  return (
    <section className="kpi-strip panel" aria-label="Ключевые показатели процесса" data-testid="kpi-strip">
      <div className="kpi-context">
        <span className="kpi-context-label">{original ? 'Исходный контекст As-Is' : 'Условия сравнения'}</span>
        <span className="kpi-context-value">{formatContext(context.monthly_volume, context.hourly_cost_rub)}</span>
      </div>
      <div className="kpi-grid">
        <Kpi label="Активное время" value={formatMinutes(metrics.active_minutes)} hint="сумма processing_min" testId="kpi-active" />
        <Kpi label="Ожидание" value={formatMinutes(metrics.waiting_minutes)} hint="сумма waiting_min; не входит в стоимость" testId="kpi-waiting" />
        <Kpi label="Полный цикл" value={formatMinutes(metrics.cycle_minutes)} hint="активное время + ожидание" accent testId="kpi-cycle" />
        <Kpi label="Трудозатраты" value={formatHours(metrics.monthly_labor_hours)} hint="объём × активное время / 60" testId="kpi-hours" />
        <Kpi label="Стоимость труда" value={formatRub(metrics.monthly_labor_cost_rub)} hint="часы × ставка; валовая оценка, не ROI" testId="kpi-cost" />
      </div>
    </section>
  );
}

function Kpi({
  label,
  value,
  hint,
  accent = false,
  testId,
}: {
  label: string;
  value: string;
  hint: string;
  accent?: boolean;
  testId: string;
}) {
  return (
    <div className={accent ? 'kpi kpi-accent' : 'kpi'} title={hint}>
      <span className="kpi-label">{label}</span>
      <span className="kpi-value" data-testid={testId} title={value}>{value}</span>
      <span className="kpi-hint">{hint}</span>
    </div>
  );
}
