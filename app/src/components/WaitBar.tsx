import type { Metrics } from '../core/model';
import type { ReadonlyStep } from '../lib/types';
import { formatMinutes } from '../core';
import { sharePercent } from '../lib/format';

interface WaitBarProps {
  steps: readonly ReadonlyStep[];
  metrics: Metrics;
  selectedStepId: string | null;
  bottleneckIds: ReadonlySet<string>;
  onSelect: (stepId: string) => void;
}

export function WaitBar({ steps, metrics, selectedStepId, bottleneckIds, onSelect }: WaitBarProps) {
  const waits = steps.filter((s) => s.waiting_min > 0);
  const activeShare = sharePercent(metrics.active_minutes, metrics.cycle_minutes) ?? 0;
  const waitingShare = sharePercent(metrics.waiting_minutes, metrics.cycle_minutes) ?? 0;

  return (
    <section className="wait-panel" aria-label="Где заявка проводит время" data-testid="wait-bar">
      <div className="wait-head">
        <div className="wait-title">
          <span>Где заявка проводит время</span>
          <span className="wait-legend">
            <span className="legend-dot legend-active" /> работа {formatMinutes(metrics.active_minutes)}
            <span className="legend-dot legend-wait" /> ожидание {formatMinutes(metrics.waiting_minutes)}
          </span>
        </div>
        <span className="wait-hint">Сегменты ожидания по этапам — нажмите, чтобы выбрать</span>
      </div>

      <div className="wait-track" role="img" aria-label={`Работа ${formatMinutes(metrics.active_minutes)}, ожидание ${formatMinutes(metrics.waiting_minutes)}`}>
        <span className="wait-seg-active" style={{ width: `${activeShare}%` }} />
        <span className="wait-seg-wait" style={{ width: `${waitingShare}%` }} />
      </div>

      {waits.length > 0 ? (
        <div className="wait-steps" aria-label="Ожидание по этапам">
          {waits.map((step) => {
            const share = sharePercent(step.waiting_min, metrics.waiting_minutes) ?? 0;
            const selected = step.step_id === selectedStepId;
            const bottleneck = bottleneckIds.has(step.step_id);
            return (
              <button
                key={step.step_id}
                type="button"
                className={`wait-step${selected ? ' is-selected' : ''}${bottleneck ? ' is-bottleneck' : ''}`}
                style={{ flexGrow: Math.max(step.waiting_min, 0.001), flexBasis: 0 }}
                title={`${step.name}: ожидание ${formatMinutes(step.waiting_min)} (${share.toFixed(0)}% ожидания)`}
                aria-label={`${step.name}: ожидание ${formatMinutes(step.waiting_min)}`}
                aria-pressed={selected}
                onClick={() => onSelect(step.step_id)}
                data-testid={`wait-segment-${step.step_id}`}
              >
                <span className="wait-step-fill" />
                {share >= 14 && <span className="wait-step-label">{step.name}</span>}
              </button>
            );
          })}
        </div>
      ) : (
        <div className="wait-empty">В этом сценарии ожиданий нет.</div>
      )}
    </section>
  );
}
