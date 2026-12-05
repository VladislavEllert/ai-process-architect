import { useEffect, useState } from 'react';
import type { Issue, ProcessSnapshot, Scenario, StepDecision, ToBeStep } from '../core/model';
import { isAutomated, TECH_LABEL, TECHNOLOGIES } from '../core';
import { formatMinutes } from '../core';
import {
  buildOverrideCandidate,
  draftForStep,
  recommendedAssumption,
  TIME_MODE_LABEL,
  type OverrideDraft,
  type TimeMode,
} from '../lib/scenarioDraft';
import { hasError } from '../lib/issues';
import { numberText, plural } from '../lib/format';
import { ACTION_LABEL, POLICY_SHORT } from '../lib/labels';
import { IssueList } from './IssueList';
import { Icon } from './Icon';

interface ScenarioEditorProps {
  process: ProcessSnapshot;
  scenario: Scenario;
  step: ToBeStep;
  decision: StepDecision;
  resetToken: number;
  onCommit: (next: Scenario, issues: Issue[], silent?: boolean) => void;
  onIssues: (issues: Issue[]) => void;
  onResetStep: () => void;
}

export function ScenarioEditor({
  process,
  scenario,
  step,
  decision,
  resetToken,
  onCommit,
  onIssues,
  onResetStep,
}: ScenarioEditorProps) {
  const override = scenario.step_overrides.find((o) => o.step_id === step.step_id);
  const [draft, setDraft] = useState<OverrideDraft>(() => draftForStep(step, override, decision));
  const [localIssues, setLocalIssues] = useState<Issue[]>([]);

  useEffect(() => {
    setDraft(draftForStep(step, scenario.step_overrides.find((o) => o.step_id === step.step_id), decision));
    setLocalIssues([]);
    onIssues([]);
    // reset only on step change or an external scenario replacement
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step.step_id, resetToken]);

  const evaluate = (next: OverrideDraft, silent: boolean) => {
    const built = buildOverrideCandidate(process, scenario, step, next);
    setLocalIssues(built.issues);
    onIssues(built.issues);
    if (built.scenario && !hasError(built.issues)) onCommit(built.scenario, built.issues, silent);
    return built;
  };

  const update = (patch: Partial<OverrideDraft>) => {
    const next = { ...draft, ...patch };
    setDraft(next);
    evaluate(next, true);
  };

  const apply = () => {
    evaluate(draft, false);
  };

  const applyRecommendation = () => {
    if (decision.verdict !== 'change' || !decision.effect) return;
    const eff = decision.effect.base;
    const next: OverrideDraft = {
      ...draft,
      technology: decision.technology,
      rationale: decision.rationale,
      processingMode: 'factor',
      processingFactor: numberText(eff.processing_factor),
      processingAssumption: eff.assumption,
      humanControl: decision.human_control ?? draft.humanControl,
    };
    setDraft(next);
    evaluate(next, false);
  };

  const allowedTech = step.automation_policy === 'manual_only'
    ? TECHNOLOGIES.filter((t) => !isAutomated(t))
    : TECHNOLOGIES;
  const humanReview = step.automation_policy === 'human_review';
  const automated = isAutomated(draft.technology);
  const hasOverride = Boolean(override);
  const activeChanged = draft.processingMode !== 'unchanged';
  const waitingChanged = draft.waitingMode !== 'unchanged';
  const factorPreview = previewFactor(step.original_processing_min, draft.processingFactor);
  const waitFactorPreview = previewFactor(step.original_waiting_min, draft.waitingFactor);
  const errors = localIssues.filter((i) => i.severity === 'error').length;

  return (
    <div className="scenario-editor" data-testid="scenario-editor">
      <div className="editor-head">
        <div>
          <div className="eyebrow">Редактор этапа To-Be</div>
          <h2 className="step-title">{step.name}</h2>
          <div className="step-subline">
            <span className="id-chip">{step.step_id}</span>
            <span className={hasOverride ? 'badge badge-accent' : 'badge'}>{hasOverride ? 'изменение в сценарии' : 'нет изменения'}</span>
            <span className="muted">{POLICY_SHORT[step.automation_policy]}</span>
          </div>
        </div>
        <div className="editor-head-actions">
          {decision.verdict === 'change' && (
            <button type="button" className="btn btn-ghost btn-small" onClick={applyRecommendation} data-testid="use-recommendation">
              Взять рекомендацию
            </button>
          )}
          <button
            type="button"
            className="btn btn-ghost btn-small"
            onClick={onResetStep}
            disabled={!hasOverride}
            data-testid="reset-step"
          >
            <Icon name="reset" size={13} />
            Сбросить этап
          </button>
        </div>
      </div>

      <div className="original-context">
        <div>
          <span className="eyebrow">As-Is</span>
          <strong>{formatMinutes(step.original_processing_min)} работа · {formatMinutes(step.original_waiting_min)} ожидание</strong>
        </div>
        <div>
          <span className="eyebrow">Сейчас в To-Be</span>
          <strong>{formatMinutes(step.processing_min)} работа · {formatMinutes(step.waiting_min)} ожидание</strong>
        </div>
      </div>

      {step.automation_policy === 'manual_only' && (
        <div className="policy-note policy-note-warn">
          <Icon name="alert" size={15} />
          <span>
            Политика «только вручную»: доступны только технологии «Ручная работа» и «Без изменений».
            Активное время можно уменьшать лишь как организационную гипотезу, не за счёт автоматизации.
            Ожидание меняется отдельным допущением.
          </span>
        </div>
      )}
      {humanReview && (
        <div className="policy-note">
          <Icon name="info" size={15} />
          <span>
            Политика «с контролем человека»: автоматизированная технология требует конкретного
            <code> human_control </code>— кто и как подтверждает результат.
          </span>
        </div>
      )}

      <div className="field">
        <label htmlFor="tech-select">Технология</label>
        <select
          id="tech-select"
          value={draft.technology}
          onChange={(event) => update({ technology: event.target.value as OverrideDraft['technology'] })}
          data-testid="tech-select"
        >
          {allowedTech.map((tech) => (
            <option key={tech} value={tech}>{TECH_LABEL[tech]}</option>
          ))}
        </select>
        <span className="field-hint">
          {ACTION_LABEL[step.action_type]} · {decision.verdict === 'change' ? `анализ рекомендует: ${TECH_LABEL[decision.technology]}` : 'анализ не требует изменения'}
        </span>
      </div>

      <div className="field">
        <label htmlFor="rationale-input">Обоснование выбора <span className="req">обязательно</span></label>
        <textarea
          id="rationale-input"
          rows={2}
          value={draft.rationale}
          onChange={(event) => update({ rationale: event.target.value })}
          placeholder="Почему технология подходит именно этому этапу"
          data-testid="rationale-input"
        />
      </div>

      <div className="time-block">
        <TimeEditor
          idPrefix="processing"
          title="Активное время"
          original={step.original_processing_min}
          mode={draft.processingMode}
          value={draft.processingValue}
          factor={draft.processingFactor}
          assumption={draft.processingAssumption}
          factorPreview={factorPreview}
          onMode={(mode) => {
            const patch: Partial<OverrideDraft> = { processingMode: mode };
            if (mode !== 'unchanged' && !draft.processingAssumption.trim() && !draft.processingValue && !draft.processingFactor) {
              patch.processingAssumption = recommendedAssumption(decision, draft.technology);
            }
            update(patch);
          }}
          onValue={(value) => update({ processingValue: value })}
          onFactor={(factor) => update({ processingFactor: factor })}
          onAssumption={(value) => update({ processingAssumption: value })}
          assumptionLabel="Допущение об изменении активного времени"
          testId="processing"
        />
        <p className="time-note">Множитель всегда считается от исходного As-Is, не от промежуточного To-Be.</p>
      </div>

      <div className="time-block">
        <TimeEditor
          idPrefix="waiting"
          title="Ожидание"
          original={step.original_waiting_min}
          mode={draft.waitingMode}
          value={draft.waitingValue}
          factor={draft.waitingFactor}
          assumption={draft.waitingAssumption}
          factorPreview={waitFactorPreview}
          onMode={(mode) => {
            const patch: Partial<OverrideDraft> = { waitingMode: mode };
            if (mode !== 'unchanged' && !draft.waitingAssumption.trim() && !draft.waitingValue && !draft.waitingFactor) {
              patch.waitingAssumption = '';
            }
            update(patch);
          }}
          onValue={(value) => update({ waitingValue: value })}
          onFactor={(factor) => update({ waitingFactor: factor })}
          onAssumption={(value) => update({ waitingAssumption: value })}
          assumptionLabel="Отдельное допущение об ожидании"
          testId="waiting"
        />
        <p className="time-note time-note-warn">
          Сокращение ожидания не выводится из автоматизации. Нужна отдельная организационная гипотеза:
          очередь, регламент, сроки.
        </p>
      </div>

      {(humanReview || draft.humanControl.trim() !== '') && (
        <div className="field">
          <label htmlFor="human-control">
            Контроль человека {humanReview && automated && <span className="req">обязательно</span>}
          </label>
          <textarea
            id="human-control"
            rows={2}
            value={draft.humanControl}
            onChange={(event) => update({ humanControl: event.target.value })}
            placeholder="Кто проверяет результат и как подтверждает"
            data-testid="human-control"
          />
          <span className="field-hint">Например: специалист подтверждает извлечённые данные до дальнейшего использования.</span>
        </div>
      )}

      {activeChanged && !draft.processingAssumption.trim() && (
        <p className="inline-warning">Активное время изменено — добавьте допущение, иначе сценарий не пройдёт проверку.</p>
      )}
      {waitingChanged && !draft.waitingAssumption.trim() && (
        <p className="inline-warning">Ожидание изменено — добавьте отдельное допущение.</p>
      )}

      <IssueList issues={localIssues} dense testId="scenario-errors" />

      <div className="editor-actions">
        <button type="button" className="btn btn-primary" onClick={apply} data-testid="apply-step">
          Сохранить изменение
        </button>
        {errors === 0 && hasOverride && <span className="editor-status"><Icon name="check" size={14} /> сценарий пересчитан</span>}
        {errors > 0 && <span className="editor-status is-error">{errors} {plural(errors, 'ошибка', 'ошибки', 'ошибок')} в черновике</span>}
      </div>
    </div>
  );
}

function previewFactor(original: number, text: string): string | null {
  const value = Number(text.trim().replace(/\s+/g, '').replace(',', '.'));
  if (text.trim() === '' || !Number.isFinite(value) || value < 0) return null;
  return `${formatMinutes(original)} × ${numberText(value)} = ${formatMinutes(original * value)}`;
}

function TimeEditor({
  idPrefix,
  title,
  original,
  mode,
  value,
  factor,
  assumption,
  factorPreview,
  onMode,
  onValue,
  onFactor,
  onAssumption,
  assumptionLabel,
  testId,
}: {
  idPrefix: string;
  title: string;
  original: number;
  mode: TimeMode;
  value: string;
  factor: string;
  assumption: string;
  factorPreview: string | null;
  onMode: (mode: TimeMode) => void;
  onValue: (value: string) => void;
  onFactor: (value: string) => void;
  onAssumption: (value: string) => void;
  assumptionLabel: string;
  testId: string;
}) {
  return (
    <div className="time-editor">
      <div className="time-editor-head">
        <span className="field-label">{title}</span>
        <span className="muted">As-Is: {formatMinutes(original)}</span>
      </div>
      <div className="time-row">
        <select
          aria-label={`${title}: способ изменения`}
          value={mode}
          onChange={(event) => onMode(event.target.value as TimeMode)}
          data-testid={`${testId}-mode`}
        >
          <option value="unchanged">{TIME_MODE_LABEL.unchanged}</option>
          <option value="value">{TIME_MODE_LABEL.value}</option>
          <option value="factor">{TIME_MODE_LABEL.factor}</option>
        </select>
        {mode === 'value' && (
          <input
            type="text"
            inputMode="decimal"
            value={value}
            onChange={(event) => onValue(event.target.value)}
            placeholder={numberText(original)}
            aria-label={`${title}: значение в минутах`}
            data-testid={`${testId}-value`}
          />
        )}
        {mode === 'factor' && (
          <input
            type="text"
            inputMode="decimal"
            value={factor}
            onChange={(event) => onFactor(event.target.value)}
            placeholder="например, 0,5"
            aria-label={`${title}: множитель от As-Is`}
            data-testid={`${testId}-factor`}
          />
        )}
      </div>
      {mode === 'factor' && factorPreview && <p className="factor-preview">{factorPreview}</p>}
      {mode !== 'unchanged' && (
        <div className="field field-tight">
          <label htmlFor={`${idPrefix}-assumption`}>
            {assumptionLabel} <span className="req">обязательно</span>
          </label>
          <textarea
            id={`${idPrefix}-assumption`}
            rows={2}
            value={assumption}
            onChange={(event) => onAssumption(event.target.value)}
            placeholder="Какая гипотеза объясняет изменение времени"
            data-testid={`${testId}-assumption`}
          />
        </div>
      )}
    </div>
  );
}
