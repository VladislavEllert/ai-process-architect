import type {
  Issue,
  ProcessSnapshot,
  Scenario,
  StepDecision,
  StepOverride,
  Technology,
} from '../core/model';
import { validateScenario, withOverride } from '../core';
import { numberText } from './format';
import type { ReadonlyStep } from './types';

export type TimeMode = 'unchanged' | 'value' | 'factor';

export interface OverrideDraft {
  technology: Technology;
  rationale: string;
  processingMode: TimeMode;
  processingValue: string;
  processingFactor: string;
  processingAssumption: string;
  waitingMode: TimeMode;
  waitingValue: string;
  waitingFactor: string;
  waitingAssumption: string;
  humanControl: string;
}

export function draftForStep(step: ReadonlyStep, override: StepOverride | undefined, decision?: StepDecision): OverrideDraft {
  const processingMode: TimeMode =
    override?.processing_min !== undefined ? 'value' : override?.processing_factor !== undefined ? 'factor' : 'unchanged';
  const waitingMode: TimeMode =
    override?.waiting_min !== undefined ? 'value' : override?.waiting_factor !== undefined ? 'factor' : 'unchanged';
  const recommended = decision?.verdict === 'change' ? decision : undefined;
  return {
    technology: override?.technology ?? recommended?.technology ?? 'manual',
    rationale: override?.rationale ?? recommended?.rationale ?? '',
    processingMode,
    processingValue: override?.processing_min !== undefined ? numberText(override.processing_min) : '',
    processingFactor: override?.processing_factor !== undefined ? numberText(override.processing_factor) : '',
    processingAssumption: override?.processing_assumption ?? '',
    waitingMode,
    waitingValue: override?.waiting_min !== undefined ? numberText(override.waiting_min) : '',
    waitingFactor: override?.waiting_factor !== undefined ? numberText(override.waiting_factor) : '',
    waitingAssumption: override?.waiting_assumption ?? '',
    humanControl: override?.human_control ?? recommended?.human_control ?? '',
  };
}

/** Текст допущения из рекомендации для выбранной технологии, если он есть. */
export function recommendedAssumption(decision: StepDecision | undefined, technology: Technology): string {
  if (!decision || decision.verdict !== 'change' || !decision.effect) return '';
  if (decision.technology !== technology) return '';
  return decision.effect.base.assumption;
}

interface NumberParse {
  value?: number;
  error?: string;
}

function parseNumber(text: string, label: string): NumberParse {
  const clean = text.trim().replace(/\s+/g, '').replace(',', '.');
  if (clean === '') return { error: `Укажите значение для поля «${label}».` };
  const value = Number(clean);
  if (!Number.isFinite(value)) return { error: `Поле «${label}»: введите число.` };
  if (value < 0) return { error: `Поле «${label}»: значение не может быть отрицательным.` };
  return { value };
}

function inputIssue(step: ReadonlyStep, path: string, message: string): Issue {
  return {
    severity: 'error',
    code: 'input.number',
    path,
    step_id: step.step_id,
    message: `Этап «${step.name}» (${step.step_id}): ${message}`,
  };
}

export interface ScenarioCandidate {
  scenario: Scenario | null;
  issues: Issue[];
}

/** Собирает изменение этапа из формы и проверяет его тем же validateScenario, что и файл/рекомендации. */
export function buildOverrideCandidate(
  process: ProcessSnapshot,
  scenario: Scenario,
  step: ReadonlyStep,
  draft: OverrideDraft,
): ScenarioCandidate {
  const existingIndex = scenario.step_overrides.findIndex((o) => o.step_id === step.step_id);
  const index = existingIndex === -1 ? scenario.step_overrides.length : existingIndex;
  const basePath = `/step_overrides/${index}`;
  const issues: Issue[] = [];

  const override: StepOverride = {
    step_id: step.step_id,
    technology: draft.technology,
    rationale: draft.rationale,
  };

  if (draft.processingMode === 'value') {
    const parsed = parseNumber(draft.processingValue, 'Активное время');
    if (parsed.error) issues.push(inputIssue(step, `${basePath}/processing_min`, parsed.error));
    else override.processing_min = parsed.value;
  } else if (draft.processingMode === 'factor') {
    const parsed = parseNumber(draft.processingFactor, 'Множитель активного времени');
    if (parsed.error) issues.push(inputIssue(step, `${basePath}/processing_factor`, parsed.error));
    else override.processing_factor = parsed.value;
  }
  if (draft.processingMode !== 'unchanged' && draft.processingAssumption.trim() !== '') {
    override.processing_assumption = draft.processingAssumption;
  }

  if (draft.waitingMode === 'value') {
    const parsed = parseNumber(draft.waitingValue, 'Ожидание');
    if (parsed.error) issues.push(inputIssue(step, `${basePath}/waiting_min`, parsed.error));
    else override.waiting_min = parsed.value;
  } else if (draft.waitingMode === 'factor') {
    const parsed = parseNumber(draft.waitingFactor, 'Множитель ожидания');
    if (parsed.error) issues.push(inputIssue(step, `${basePath}/waiting_factor`, parsed.error));
    else override.waiting_factor = parsed.value;
  }
  if (draft.waitingMode !== 'unchanged' && draft.waitingAssumption.trim() !== '') {
    override.waiting_assumption = draft.waitingAssumption;
  }

  if (draft.humanControl.trim() !== '') override.human_control = draft.humanControl;

  const next = withOverride(scenario, override, step.step_id);
  const coreIssues = validateScenario(process, next);
  return { scenario: next, issues: [...issues, ...coreIssues] };
}

export interface ContextDraftValues {
  volume: string;
  rate: string;
}

export function contextDraft(process: ProcessSnapshot, scenario: Scenario): ContextDraftValues {
  return {
    volume: String(scenario.comparison_context?.monthly_volume ?? process.monthly_volume),
    rate: String(scenario.comparison_context?.hourly_cost_rub ?? process.hourly_cost_rub),
  };
}

/** Условия сравнения действуют на обе колонки. Возвращает null, если ввод не разобран. */
export function buildContextCandidate(
  process: ProcessSnapshot,
  scenario: Scenario,
  volumeText: string,
  rateText: string,
): ScenarioCandidate {
  const issues: Issue[] = [];
  const volumeClean = volumeText.trim().replace(/\s+/g, '');
  const volume = Number(volumeClean);
  if (!/^\d+$/.test(volumeClean) || !Number.isInteger(volume) || volume < 1) {
    issues.push({
      severity: 'error',
      code: 'input.integer',
      path: '/comparison_context/monthly_volume',
      message: 'Объём: укажите целое число заявок в месяц, не меньше 1.',
    });
  }
  const rateParsed = parseNumber(rateText, 'Ставка');
  if (rateParsed.error) {
    issues.push({
      severity: 'error',
      code: 'input.number',
      path: '/comparison_context/hourly_cost_rub',
      message: `Ставка: ${rateParsed.error}`,
    });
  }
  if (issues.length > 0) return { scenario: null, issues };

  const cc: { monthly_volume?: number; hourly_cost_rub?: number } = {};
  if (volume !== process.monthly_volume) cc.monthly_volume = volume;
  if (rateParsed.value !== process.hourly_cost_rub) cc.hourly_cost_rub = rateParsed.value;

  const next: Scenario = { ...scenario };
  if (Object.keys(cc).length > 0) next.comparison_context = cc;
  else delete next.comparison_context;

  return { scenario: next, issues: validateScenario(process, next) };
}

export function scenarioIsEmpty(scenario: Scenario): boolean {
  return scenario.step_overrides.length === 0 && !scenario.comparison_context;
}

export const TIME_MODE_LABEL: Record<TimeMode, string> = {
  unchanged: 'Без изменений',
  value: 'Прямое значение',
  factor: 'Множитель от As-Is',
};
