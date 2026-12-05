import type { Metrics } from '../core/model';
import { formatHours, formatMinutes, formatRub } from '../core';

interface KpiStripProps {
  metrics: Metrics;
}

export function KpiStrip({ metrics }: KpiStripProps) {
  return (
    <section className="metric-grid" aria-label="Ключевые показатели процесса" data-testid="kpi-strip">
      <Kpi label="Активное время" value={formatMinutes(metrics.active_minutes)} hint="Время работы сотрудников на одну заявку" testId="kpi-active" />
      <Kpi label="Ожидание" value={formatMinutes(metrics.waiting_minutes)} hint="Время, когда заявка ждёт; в стоимость труда не входит" testId="kpi-waiting" />
      <Kpi label="Полный цикл" value={formatMinutes(metrics.cycle_minutes)} hint="Активное время + ожидание" testId="kpi-cycle" />
      <Kpi label="Трудозатраты в месяц" value={formatHours(metrics.monthly_labor_hours)} hint="Объём × активное время / 60" testId="kpi-hours" />
      <Kpi label="Стоимость труда в месяц" value={formatRub(metrics.monthly_labor_cost_rub)} hint="Часы × ставка; валовая оценка, не ROI" testId="kpi-cost" />
    </section>
  );
}

function Kpi({ label, value, hint, testId }: { label: string; value: string; hint: string; testId: string }) {
  return (
    <div className="metric" title={hint}>
      <span className="metric-label">{label}</span>
      <span className="metric-value" data-testid={testId}>{value}</span>
    </div>
  );
}
