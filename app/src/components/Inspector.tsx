import type { Analysis, ProcessSnapshot, StepDecision, ToBeStep } from '../core/model';
import type { ReadonlyStep } from '../lib/types';
import { TECH_LABEL } from '../core';
import { formatMinutes, formatPercent, formatRub } from '../core';
import { ACTION_LABEL, LEVEL_LABEL, POLICY_SHORT } from '../lib/labels';
import { factorText, formatContext, sharePercent } from '../lib/format';
import { Icon } from './Icon';

export function StepNav({
  steps,
  selectedStepId,
  onSelect,
}: {
  steps: readonly ReadonlyStep[];
  selectedStepId: string | null;
  onSelect: (stepId: string) => void;
}) {
  const index = steps.findIndex((s) => s.step_id === selectedStepId);
  if (index === -1) return null;
  const step = steps[index];
  return (
    <div className="inspector-nav" data-testid="step-nav">
      <button
        type="button"
        className="icon-btn"
        onClick={() => onSelect(steps[index - 1].step_id)}
        disabled={index === 0}
        aria-label="Предыдущий этап"
        data-testid="inspector-prev"
      >
        <Icon name="chevron-left" size={15} />
      </button>
      <span className="step-counter">{index + 1} из {steps.length}</span>
      <button
        type="button"
        className="icon-btn"
        onClick={() => onSelect(steps[index + 1].step_id)}
        disabled={index === steps.length - 1}
        aria-label="Следующий этап"
        data-testid="inspector-next"
      >
        <Icon name="chevron-right" size={15} />
      </button>
      <span className="step-nav-hint" title={step.name}>этап {step.step_id}</span>
    </div>
  );
}

export function StepFacts({
  step,
  mode,
  totalCycle,
}: {
  step: ReadonlyStep;
  mode: 'as-is' | 'to-be';
  totalCycle?: number;
}) {
  const toBe = mode === 'to-be' && 'original_processing_min' in step ? (step as unknown as ToBeStep) : null;
  const cycle = totalCycle ?? step.processing_min + step.waiting_min;
  const share = sharePercent(step.processing_min + step.waiting_min, cycle);
  const activeDelta = toBe ? toBe.original_processing_min - step.processing_min : 0;
  const waitDelta = toBe ? toBe.original_waiting_min - step.waiting_min : 0;

  return (
    <dl className="facts">
      <div className="fact">
        <dt>Роль</dt>
        <dd>{step.role}</dd>
      </div>
      <div className="fact">
        <dt>Тип действия</dt>
        <dd>{ACTION_LABEL[step.action_type]}</dd>
      </div>
      <div className="fact">
        <dt>Политика</dt>
        <dd>{POLICY_SHORT[step.automation_policy]}</dd>
      </div>
      <div className="fact">
        <dt>Активное время</dt>
        <dd>
          <strong>{formatMinutes(step.processing_min)}</strong>
          {toBe && activeDelta !== 0 && <span className="fact-original">исходно {formatMinutes(toBe.original_processing_min)}</span>}
        </dd>
      </div>
      <div className="fact">
        <dt>Ожидание</dt>
        <dd>
          <strong>{formatMinutes(step.waiting_min)}</strong>
          {toBe && waitDelta !== 0 && <span className="fact-original">исходно {formatMinutes(toBe.original_waiting_min)}</span>}
        </dd>
      </div>
      <div className="fact">
        <dt>Доля цикла</dt>
        <dd>{formatPercent(share)}</dd>
      </div>
      {step.error_rate !== undefined ? (
        <div className="fact">
          <dt>Доля ошибок</dt>
          <dd>
            {formatPercent(step.error_rate * 100)} <span className="fact-note">диагностика, не входит в KPI</span>
          </dd>
        </div>
      ) : (
        <div className="fact">
          <dt>Доля ошибок</dt>
          <dd><span className="muted">не указана</span></dd>
        </div>
      )}
      {toBe?.technology && (
        <div className="fact">
          <dt>Технология To-Be</dt>
          <dd>{TECH_LABEL[toBe.technology]}</dd>
        </div>
      )}
    </dl>
  );
}

export function StepDescription({ step }: { step: ReadonlyStep }) {
  if (!step.description) return null;
  return <p className="step-description">{step.description}</p>;
}

export function decisionFor(analysis: Analysis, stepId: string): StepDecision | undefined {
  return analysis.decisions.find((d) => d.step_id === stepId);
}

export function AsIsInspector({
  process,
  steps,
  selectedStepId,
  analysis,
  onSelect,
  onOpenAnalysis,
}: {
  process: ProcessSnapshot;
  steps: readonly ReadonlyStep[];
  selectedStepId: string | null;
  analysis: Analysis;
  onSelect: (stepId: string) => void;
  onOpenAnalysis: () => void;
}) {
  const step = steps.find((s) => s.step_id === selectedStepId) ?? null;
  return (
    <aside className="inspector panel" aria-label="Инспектор этапа" data-testid="inspector">
      <div className="inspector-head">
        <div>
          <div className="eyebrow">Инспектор этапа</div>
          <div className="inspector-sub">Данные исходного снимка As-Is</div>
        </div>
        <StepNav steps={steps} selectedStepId={selectedStepId} onSelect={onSelect} />
      </div>

      {step ? (
        <div className="inspector-body">
          <h2 className="step-title" data-testid="inspector-step-name">{step.name}</h2>
          <div className="step-subline">
            <span className="id-chip">{step.step_id}</span>
            <span className="muted">{step.role}</span>
          </div>
          <StepDescription step={step} />
          <StepFacts step={step} mode="as-is" totalCycle={steps.reduce((a, s) => a + s.processing_min + s.waiting_min, 0)} />

          <DecisionSnippet analysis={analysis} stepId={step.step_id} onOpenAnalysis={onOpenAnalysis} />

          <div className="inspector-context">
            <div className="eyebrow">Исходный контекст</div>
            <p>{formatContext(process.monthly_volume, process.hourly_cost_rub)}</p>
            <p className="muted">As-Is не изменяется при редактировании To-Be. Ожидание не входит в стоимость труда.</p>
          </div>
        </div>
      ) : (
        <div className="inspector-body empty-inspector">
          <Icon name="info" size={18} />
          <p>Выберите этап на графе или стрелками выше. Детали появятся здесь, а граф останется на месте.</p>
        </div>
      )}
    </aside>
  );
}

function DecisionSnippet({
  analysis,
  stepId,
  onOpenAnalysis,
}: {
  analysis: Analysis;
  stepId: string;
  onOpenAnalysis: () => void;
}) {
  const decision = decisionFor(analysis, stepId);
  if (!decision) return null;
  const change = decision.verdict === 'change';
  return (
    <div className={change ? 'decision-snippet is-change' : 'decision-snippet'}>
      <div className="decision-snippet-head">
        <span className={change ? 'badge badge-accent' : 'badge'}>{change ? 'Рекомендация' : 'Оставить'}</span>
        <span className="muted">{TECH_LABEL[decision.technology]}</span>
      </div>
      <p>{decision.problem ?? decision.rationale}</p>
      {change && decision.effect && (
        <div className="decision-snippet-levels">
          {(['cautious', 'base', 'bold'] as const).map((level) => (
            <span key={level}>
              {LEVEL_LABEL[level]}: {factorText(decision.effect![level].processing_factor)}
            </span>
          ))}
        </div>
      )}
      <button type="button" className="btn btn-ghost btn-small" onClick={onOpenAnalysis}>
        Открыть аргументы анализа
        <Icon name="arrow-right" size={14} />
      </button>
    </div>
  );
}

export function ProcessFacts({ process }: { process: ProcessSnapshot }) {
  return (
    <div className="process-facts">
      <span>{process.steps.length} этапов</span>
      <span>{formatRub(process.hourly_cost_rub)}/ч</span>
      <span>{process.monthly_volume} заявок/мес</span>
    </div>
  );
}
