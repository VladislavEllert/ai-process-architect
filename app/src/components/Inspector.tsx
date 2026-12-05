import { useMemo, useRef, type ReactNode, type Ref } from 'react';
import type { Analysis, StepDecision, ToBeStep } from '../core/model';
import type { ReadonlyStep } from '../lib/types';
import { TECH_LABEL } from '../core';
import { formatMinutes, formatPercent } from '../core';
import type { AutomationPolicy } from '../core/model';
import { ACTION_LABEL } from '../lib/labels';
import { sharePercent } from '../lib/format';
import { Icon } from './Icon';
import { useTallestVariant } from '../lib/useTallestVariant';

const POLICY_VALUE: Record<AutomationPolicy, string> = {
  allow: 'Разрешена',
  human_review: 'С контролем человека',
  manual_only: 'Только вручную',
};

function StepNav({
  steps,
  index,
  onSelect,
}: {
  steps: readonly ReadonlyStep[];
  index: number;
  onSelect: (stepId: string) => void;
}) {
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
        <Icon name="chevron-left" size={18} />
      </button>
      <button
        type="button"
        className="icon-btn"
        onClick={() => onSelect(steps[index + 1].step_id)}
        disabled={index === steps.length - 1}
        aria-label="Следующий этап"
        data-testid="inspector-next"
      >
        <Icon name="chevron-right" size={18} />
      </button>
    </div>
  );
}

/** Side panel shell: step position on the left, previous/next on the right. */
export function InspectorShell({
  label,
  steps,
  selectedStepId,
  onSelect,
  testId,
  scroll = false,
  panelRef,
  minHeight,
  children,
}: {
  label: string;
  steps: readonly ReadonlyStep[];
  selectedStepId: string | null;
  onSelect: (stepId: string) => void;
  testId: string;
  /** Wide screens: keep the head in place and scroll the body inside the viewport. */
  scroll?: boolean;
  panelRef?: Ref<HTMLElement>;
  /** Height of the tallest step: switching steps never resizes the panel or moves the graph. */
  minHeight?: number;
  children: ReactNode;
}) {
  const index = steps.findIndex((s) => s.step_id === selectedStepId);
  const current = index === -1 ? null : steps[index];
  return (
    <aside
      ref={panelRef}
      className={scroll ? 'inspector inspector-scroll panel' : 'inspector panel'}
      style={minHeight ? { minHeight } : undefined}
      aria-label={label}
      data-testid={testId}
    >
      {index !== -1 && current && (
        <div className="inspector-head">
          <div className="inspector-head-main">
            <span className="step-counter">Этап {index + 1} из {steps.length}</span>
            <h2 className="step-title" data-testid="inspector-step-name" title={`${current.name} · ID этапа: ${current.step_id}`}>{current.name}</h2>
            <p className="step-subline" title={`${current.role} · ${ACTION_LABEL[current.action_type]}`}>
              {current.role} · {ACTION_LABEL[current.action_type]}
            </p>
          </div>
          <StepNav steps={steps} index={index} onSelect={onSelect} />
        </div>
      )}
      {children}
    </aside>
  );
}

export function StepHeading({ step, testId }: { step: ReadonlyStep; testId?: string }) {
  return (
    <div>
      <h2 className="step-title" data-testid={testId} title={`ID этапа: ${step.step_id}`}>{step.name}</h2>
      <p className="step-subline">{step.role} · {ACTION_LABEL[step.action_type]}</p>
    </div>
  );
}

/** Two headline numbers; in To-Be the As-Is value is shown only when it differs. */
export function StepTimes({ step }: { step: ReadonlyStep }) {
  const toBe = 'original_processing_min' in step ? (step as unknown as ToBeStep) : null;
  const was = (now: number, before: number | undefined) =>
    before !== undefined && before !== now ? <em>было {formatMinutes(before)}</em> : null;
  return (
    <div className="stat-pair">
      <div className="stat">
        <span className="label">Работа</span>
        <strong>{formatMinutes(step.processing_min)}</strong>
        {was(step.processing_min, toBe?.original_processing_min)}
      </div>
      <div className="stat">
        <span className="label">Ожидание</span>
        <strong>{formatMinutes(step.waiting_min)}</strong>
        {was(step.waiting_min, toBe?.original_waiting_min)}
      </div>
    </div>
  );
}

export function StepFacts({ step, totalCycle }: { step: ReadonlyStep; totalCycle: number }) {
  const share = sharePercent(step.processing_min + step.waiting_min, totalCycle);
  return (
    <dl className="facts">
      <div className="fact">
        <dt>Автоматизация</dt>
        <dd>{POLICY_VALUE[step.automation_policy]}</dd>
      </div>
      <div className="fact">
        <dt>Доля в цикле</dt>
        <dd>{formatPercent(share)}</dd>
      </div>
      {step.error_rate !== undefined && (
        <div className="fact">
          <dt>Доля ошибок</dt>
          <dd>{formatPercent(step.error_rate * 100)}</dd>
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

interface AsIsPanelProps {
  steps: readonly ReadonlyStep[];
  selectedStepId: string | null;
  analysis: Analysis;
  onSelect: (stepId: string) => void;
  onOpenAnalysis: () => void;
}

const noop = () => {};

export function AsIsInspector(props: AsIsPanelProps) {
  const panelRef = useRef<HTMLElement | null>(null);
  const keys = useMemo(() => props.steps.map((s) => s.step_id), [props.steps]);
  const minHeight = useTallestVariant(
    panelRef,
    keys,
    (stepId) => <AsIsPanel key={stepId} {...props} selectedStepId={stepId} onSelect={noop} onOpenAnalysis={noop} />,
    [props.analysis],
  );
  return <AsIsPanel {...props} panelRef={panelRef} minHeight={minHeight} />;
}

function AsIsPanel({
  steps,
  selectedStepId,
  analysis,
  onSelect,
  onOpenAnalysis,
  panelRef,
  minHeight,
}: AsIsPanelProps & { panelRef?: Ref<HTMLElement>; minHeight?: number }) {
  const step = steps.find((s) => s.step_id === selectedStepId) ?? null;
  const totalCycle = steps.reduce((a, s) => a + s.processing_min + s.waiting_min, 0);
  return (
    <InspectorShell label="Инспектор этапа" steps={steps} selectedStepId={selectedStepId} onSelect={onSelect} testId="inspector" panelRef={panelRef} minHeight={minHeight}>
      {step ? (
        <div className="inspector-body">
          <StepDescription step={step} />
          <StepTimes step={step} />
          <StepFacts step={step} totalCycle={totalCycle} />
          <DecisionSnippet analysis={analysis} stepId={step.step_id} onOpenAnalysis={onOpenAnalysis} />
        </div>
      ) : (
        <div className="inspector-body empty-inspector">
          <Icon name="info" size={18} />
          <p>Выберите этап на схеме.</p>
        </div>
      )}
    </InspectorShell>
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
    <div className="section">
      <span className="label">Рекомендация</span>
      <span className="section-title">{change ? TECH_LABEL[decision.technology] : 'Оставить как есть'}</span>
      <p className="muted">{decision.problem ?? decision.rationale}</p>
      <button type="button" className="btn btn-link" onClick={onOpenAnalysis}>
        Почему так
        <Icon name="arrow-right" size={16} />
      </button>
    </div>
  );
}
