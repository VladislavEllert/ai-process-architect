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
import { numberText } from '../lib/format';
import { FieldError } from './IssueList';
import { isRequiredTextIssue, issueFor, lastSegment } from '../lib/fieldErrors';
import { Icon } from './Icon';
import { StepTimes } from './Inspector';

interface ScenarioEditorProps {
  process: ProcessSnapshot;
  scenario: Scenario;
  step: ToBeStep;
  decision: StepDecision;
  resetToken: number;
  onCommit: (next: Scenario, issues: Issue[], silent?: boolean) => void;
  onIssues: (issues: Issue[]) => void;
  onDraftChange?: (dirty: boolean) => void;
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
  onDraftChange,
  onResetStep,
}: ScenarioEditorProps) {
  const override = scenario.step_overrides.find((o) => o.step_id === step.step_id);
  const [draft, setDraft] = useState<OverrideDraft>(() => draftForStep(step, override, decision));
  const [localIssues, setLocalIssues] = useState<Issue[]>([]);
  // Rationale is asked only once the user starts changing the step.
  const [touched, setTouched] = useState(false);
  // Empty required fields are flagged only after a save attempt; typos are flagged at once.
  const [attempted, setAttempted] = useState(false);
  // Valid edits are saved as you type; the button is only needed for a draft that did not pass.
  const [pending, setPending] = useState(false);

  useEffect(() => {
    setDraft(draftForStep(step, scenario.step_overrides.find((o) => o.step_id === step.step_id), decision));
    setLocalIssues([]);
    setTouched(false);
    setAttempted(false);
    setPending(false);
    onIssues([]);
    onDraftChange?.(false);
    // reset only on step change or an external scenario replacement
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step.step_id, resetToken]);

  // A draft that never passed validation lives only in this component, so the
  // process loader has to know about it before replacing the process.
  useEffect(() => () => onDraftChange?.(false), [onDraftChange]);

  const evaluate = (next: OverrideDraft, silent: boolean) => {
    const built = buildOverrideCandidate(process, scenario, step, next);
    setLocalIssues(built.issues);
    onIssues(built.issues);
    const committed = Boolean(built.scenario && !hasError(built.issues));
    setPending(!committed);
    onDraftChange?.(!committed);
    if (built.scenario && !hasError(built.issues)) onCommit(built.scenario, built.issues, silent);
    return built;
  };

  const update = (patch: Partial<OverrideDraft>) => {
    setTouched(true);
    const next = { ...draft, ...patch };
    setDraft(next);
    evaluate(next, true);
  };

  const apply = () => {
    if (!pending) return;
    setAttempted(true);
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
  const factorPreview = previewFactor(step.original_processing_min, draft.processingFactor);
  const waitFactorPreview = previewFactor(step.original_waiting_min, draft.waitingFactor);
  const visibleIssues = attempted ? localIssues : localIssues.filter((i) => !isRequiredTextIssue(i));
  const err = (...keys: string[]) => issueFor(visibleIssues, ...keys);
  const mappedKeys = ['technology', 'rationale', 'processing_min', 'processing_factor', 'processing_assumption',
    'waiting_min', 'waiting_factor', 'waiting_assumption', 'human_control'];
  const otherIssues = visibleIssues.filter((i) => !mappedKeys.includes(lastSegment(i.path)));
  const invalid = (issue: ReturnType<typeof err>) => (issue?.severity === 'error' ? true : undefined);
  const techIssue = err('technology');
  const rationaleIssue = err('rationale');
  const humanIssue = err('human_control');

  return (
    <div className="editor" data-testid="scenario-editor">
      <StepTimes step={step} />

      {(decision.verdict === 'change' || hasOverride) && (
      <div className="editor-tools">
        {decision.verdict === 'change' && (
          <button
            type="button"
            className="btn btn-ghost btn-small"
            onClick={applyRecommendation}
            title={`Анализ рекомендует: ${TECH_LABEL[decision.technology]}`}
            data-testid="use-recommendation"
          >
            Взять рекомендацию
          </button>
        )}
        {hasOverride && (
          <button
            type="button"
            className="btn btn-ghost btn-small"
            onClick={onResetStep}
            title="Вернуть этап к As-Is"
            data-testid="reset-step"
          >
            Сбросить этап
          </button>
        )}
      </div>
      )}

      {step.automation_policy === 'manual_only' && (
        <div className="note note-warn">
          <Icon name="alert" size={15} />
          <span>Только вручную — автоматизация недоступна.</span>
        </div>
      )}
      {humanReview && automated && (
        <div className="note">
          <Icon name="info" size={15} />
          <span>Нужен контроль человека: кто и как подтверждает результат.</span>
        </div>
      )}

      <div className="field">
        <label htmlFor="tech-select">Технология</label>
        <select
          id="tech-select"
          value={draft.technology}
          onChange={(event) => update({ technology: event.target.value as OverrideDraft['technology'] })}
          aria-invalid={invalid(techIssue)}
          data-testid="tech-select"
        >
          {allowedTech.map((tech) => (
            <option key={tech} value={tech}>{TECH_LABEL[tech]}</option>
          ))}
        </select>
        <FieldError issue={techIssue} />
      </div>

      {(hasOverride || touched) && (
      <div className="field">
        <label htmlFor="rationale-input">Обоснование<span className="req" aria-label="обязательно">*</span></label>
        <textarea
          id="rationale-input"
          rows={2}
          value={draft.rationale}
          onChange={(event) => update({ rationale: event.target.value })}
          placeholder="Почему технология подходит этому этапу"
          aria-invalid={invalid(rationaleIssue)}
          data-testid="rationale-input"
        />
        <FieldError issue={rationaleIssue} />
      </div>
      )}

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
        assumptionLabel="Почему изменится время"
        timeIssue={err('processing_min', 'processing_factor')}
        assumptionIssue={err('processing_assumption')}
        hint="Множитель считается от исходного As-Is"
        testId="processing"
      />

      <TimeEditor
        idPrefix="waiting"
        title="Ожидание"
        original={step.original_waiting_min}
        mode={draft.waitingMode}
        value={draft.waitingValue}
        factor={draft.waitingFactor}
        assumption={draft.waitingAssumption}
        factorPreview={waitFactorPreview}
        onMode={(mode) => update({ waitingMode: mode })}
        onValue={(value) => update({ waitingValue: value })}
        onFactor={(factor) => update({ waitingFactor: factor })}
        onAssumption={(value) => update({ waitingAssumption: value })}
        assumptionLabel="Почему сократится ожидание"
        timeIssue={err('waiting_min', 'waiting_factor')}
        assumptionIssue={err('waiting_assumption')}
        hint="Автоматизация не сокращает ожидание: нужна отдельная организационная гипотеза"
        testId="waiting"
      />

      {(humanReview || draft.humanControl.trim() !== '') && (
        <div className="field">
          <label htmlFor="human-control">
            Контроль человека{humanReview && automated && <span className="req" aria-label="обязательно">*</span>}
          </label>
          <textarea
            id="human-control"
            rows={2}
            value={draft.humanControl}
            onChange={(event) => update({ humanControl: event.target.value })}
            placeholder="Кто проверяет результат и как подтверждает"
            aria-invalid={invalid(humanIssue)}
            data-testid="human-control"
          />
          <FieldError issue={humanIssue} />
        </div>
      )}

      {otherIssues.map((issue, i) => <FieldError key={i} issue={issue} />)}

      <div className="editor-actions">
        <button
          type="button"
          className="btn btn-primary"
          onClick={apply}
          aria-disabled={!pending}
          title={pending ? 'Проверить и сохранить этап' : 'Нет несохранённых изменений'}
          data-testid="apply-step"
        >
          Сохранить
        </button>
        <span className="muted editor-status" role="status" data-testid="editor-status">
          {pending ? 'Есть несохранённые изменения' : touched ? 'Сохранено, показатели пересчитаны' : 'Изменения сохраняются автоматически'}
        </span>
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
  timeIssue,
  assumptionIssue,
  hint,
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
  timeIssue?: Issue;
  assumptionIssue?: Issue;
  hint: string;
  testId: string;
}) {
  const timeInvalid = timeIssue?.severity === 'error' || undefined;
  return (
    <div className="time-editor">
      <span className="field-label" title={hint}>{title}</span>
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
            aria-invalid={timeInvalid}
            data-testid={`${testId}-value`}
          />
        )}
        {mode === 'factor' && (
          <input
            type="text"
            inputMode="decimal"
            value={factor}
            onChange={(event) => onFactor(event.target.value)}
            placeholder="0,5"
            aria-label={`${title}: множитель от As-Is`}
            aria-invalid={timeInvalid}
            data-testid={`${testId}-factor`}
          />
        )}
      </div>
      <FieldError issue={timeIssue} />
      {mode === 'factor' && factorPreview && !timeIssue && <p className="factor-preview">{factorPreview}</p>}
      {mode !== 'unchanged' && (
        <div className="field">
          <label htmlFor={`${idPrefix}-assumption`}>
            {assumptionLabel}<span className="req" aria-label="обязательно">*</span>
          </label>
          <textarea
            id={`${idPrefix}-assumption`}
            rows={2}
            value={assumption}
            onChange={(event) => onAssumption(event.target.value)}
            placeholder={hint}
            aria-invalid={assumptionIssue?.severity === 'error' || undefined}
            data-testid={`${testId}-assumption`}
          />
          <FieldError issue={assumptionIssue} />
        </div>
      )}
    </div>
  );
}
