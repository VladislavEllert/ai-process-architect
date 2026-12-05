// Контракты ядра. Единственный автор — Андрей; менять только по договорённости с Владом.
// Ядро — чистый TypeScript: без React, DOM и сетевых вызовов.
// Первоисточники: fixtures/Test data/{process.schema.json, to_be.schema.json,
// FIELD_GUIDE.md, TO_BE_RULES.md, CALCULATION_RULES.md}.

// ─── Справочники (значения enum из схем организаторов) ───────────────────────

export const ACTION_TYPES = [
  'data_entry',
  'document_analysis',
  'rule_check',
  'data_lookup',
  'expert_judgment',
  'approval',
  'notification',
  'reporting',
  'other',
] as const;
export type ActionType = (typeof ACTION_TYPES)[number];

export const AUTOMATION_POLICIES = ['allow', 'human_review', 'manual_only'] as const;
export type AutomationPolicy = (typeof AUTOMATION_POLICIES)[number];

export const TECHNOLOGIES = [
  'manual',
  'rules_api',
  'rpa',
  'classic_ml',
  'ocr_llm_human_review',
  'llm_assistant',
  'template_automation',
  'none',
] as const;
export type Technology = (typeof TECHNOLOGIES)[number];

/** Автоматизированная технология — любая, кроме `manual` и `none`. */
export const isAutomated = (t: Technology): boolean => t !== 'manual' && t !== 'none';

// ─── Входной процесс (process.schema.json) ───────────────────────────────────

export interface Step {
  step_id: string;
  name: string;
  role: string;
  action_type: ActionType;
  processing_min: number;
  waiting_min: number;
  /** Только диагностика, в расчёт KPI не входит. */
  error_rate?: number;
  automation_policy: AutomationPolicy;
  /** У каждого этапа, кроме последнего, ровно один id — следующего элемента массива; у последнего `[]`. */
  next_steps: string[];
  description?: string;
}

export interface Process {
  process_id: string;
  name: string;
  description?: string;
  monthly_volume: number;
  hourly_cost_rub: number;
  steps: Step[];
}

/** Снимок As-Is: глубоко заморожен после валидации и никогда не меняется. */
export type ProcessSnapshot = DeepReadonly<Process>;

// ─── Сценарий To-Be (to_be.schema.json) ──────────────────────────────────────

export interface ComparisonContext {
  monthly_volume?: number;
  hourly_cost_rub?: number;
}

export interface StepOverride {
  step_id: string;
  technology: Technology;
  rationale: string;
  /** Взаимоисключающе с `processing_factor`. */
  processing_min?: number;
  /** Множитель от исходного As-Is, никогда от промежуточного To-Be. */
  processing_factor?: number;
  /** Взаимоисключающе с `waiting_factor`. */
  waiting_min?: number;
  waiting_factor?: number;
  /** Обязательно, если меняется активное время. */
  processing_assumption?: string;
  /** Обязательно, если меняется ожидание; не выводится из сокращения активного времени. */
  waiting_assumption?: string;
  /** Обязательно для `human_review` с автоматизированной технологией. */
  human_control?: string;
}

export interface Scenario {
  scenario_id: string;
  process_id: string;
  name: string;
  note?: string;
  /** Единые условия сравнения: действуют и на As-Is, и на To-Be. */
  comparison_context?: ComparisonContext;
  step_overrides: StepOverride[];
}

/** Пустой сценарий = To-Be совпадает с As-Is; так делается сброс. */
export const emptyScenario = (process: ProcessSnapshot): Scenario => ({
  scenario_id: 'empty',
  process_id: process.process_id,
  name: 'Без изменений',
  step_overrides: [],
});

// ─── Контекст сравнения и KPI (CALCULATION_RULES.md) ─────────────────────────

/** Разрешённый контекст: поле из `comparison_context`, иначе из As-Is. */
export interface Context {
  monthly_volume: number;
  hourly_cost_rub: number;
}

export interface Metrics {
  active_minutes: number;
  waiting_minutes: number;
  cycle_minutes: number;
  monthly_labor_hours: number;
  monthly_labor_cost_rub: number;
}

/** Эффект = As-Is − To-Be; отрицательное значение — ухудшение. */
export interface Delta {
  active_saved_per_case_min: number;
  waiting_saved_per_case_min: number;
  cycle_saved_per_case_min: number;
  monthly_labor_hours_saved: number;
  /** Условная валовая экономия трудозатрат, не ROI. */
  gross_labor_saving_rub_per_month: number;
  /** `null`, если база равна нулю. */
  active_reduction_percent: number | null;
  cycle_reduction_percent: number | null;
}

export interface Comparison {
  context: Context;
  /** true, если контекст отличается от исходного процесса (показать индикатор и сброс). */
  context_overridden: boolean;
  as_is: Metrics;
  to_be: Metrics;
  delta: Delta;
}

// ─── Ошибки и результат ──────────────────────────────────────────────────────

export interface Issue {
  severity: 'error' | 'warning';
  /** Машинный код, по нему пишутся тесты: 'schema.minimum', 'graph.unknown_ref', 'scenario.both_value_and_factor' … */
  code: string;
  /** Понятный текст по-русски: этап, поле, значение, правило. */
  message: string;
  /** JSON Pointer: '/steps/1/processing_min'. Пусто для ошибок разбора. */
  path: string;
  step_id?: string;
  /** Для ошибок разбора JSON, нумерация с 1. */
  line?: number;
  column?: number;
}

export type Result<T> =
  | { ok: true; value: T; warnings: Issue[] }
  | { ok: false; errors: Issue[] };

// ─── To-Be ───────────────────────────────────────────────────────────────────

export interface ToBeStep extends Step {
  /** Исходные значения As-Is для отображения Δ. */
  original_processing_min: number;
  original_waiting_min: number;
  /** Технология из сценария; `undefined` — рекомендация не назначена. */
  technology?: Technology;
  override?: StepOverride;
}

export interface ToBe {
  process_id: string;
  /** Тот же состав, порядок, id, связи и политики, что у As-Is. */
  steps: ToBeStep[];
  context: Context;
}

// ─── Анализ ──────────────────────────────────────────────────────────────────

export type AssumptionLevel = 'cautious' | 'base' | 'bold';
export const ASSUMPTION_LEVELS: readonly AssumptionLevel[] = ['cautious', 'base', 'bold'];

/** Признак этапа со значением и порогом — основа объяснения решения. */
export interface Signal {
  id: string;
  label: string;
  value: number;
  unit: 'min' | 'hours_month' | 'share' | 'rate';
  threshold?: number;
  triggered: boolean;
}

export interface Finding {
  kind: 'active_hotspot' | 'waiting_bottleneck' | 'error_prone' | 'insufficient_data';
  step_id: string;
  title: string;
  evidence: Signal[];
}

export interface RejectedAlternative {
  technology: Technology;
  reason: string;
}

/** Эффект технологии для одного уровня допущений: множитель активного времени. */
export interface TechnologyEffect {
  processing_factor: number;
  /** Готовый текст для `processing_assumption`. */
  assumption: string;
}

/** Эффект организационной меры для одного уровня: множитель ожидания. */
export interface WaitingEffect {
  waiting_factor: number;
  /** Готовый текст для `waiting_assumption`. */
  assumption: string;
}

/** Организационная мера против долгого ожидания; в рекомендованный сценарий не входит, её добавляет человек. */
export interface WaitingOption {
  measure: string;
  actions: string[];
  effect: Record<AssumptionLevel, WaitingEffect>;
}

export interface StepDecision {
  step_id: string;
  verdict: 'change' | 'keep';
  technology: Technology;
  problem?: string;
  signals: Signal[];
  rationale: string;
  rejected: RejectedAlternative[];
  risks: string[];
  constraints: string[];
  human_control?: string;
  assumptions: string[];
  /** Эффект по уровням; только для `verdict: 'change'`. Ожидание не трогается. */
  effect?: Record<AssumptionLevel, TechnologyEffect>;
  /** Мера против долгого ожидания; только для узкого места ожидания. */
  waiting?: WaitingOption;
  /** Что предложить человеку на этапе, который остаётся за ним; KPI не меняет. */
  human_support?: string[];
  /** Сложность внедрения выбранной технологии. */
  complexity?: 'low' | 'medium' | 'high';
}

export interface Analysis {
  process_id: string;
  verdict: 'improve' | 'keep_as_is';
  /** Почему такой общий вывод; для 'keep_as_is' — обязательно. */
  reasons: string[];
  findings: Finding[];
  /** По одному решению на каждый этап, в порядке процесса. */
  decisions: StepDecision[];
  /** Рекомендованный сценарий базового уровня; проходит validateScenario. */
  recommended: Scenario;
}

// ─── «Цель → план» ───────────────────────────────────────────────────────────

export type Goal =
  | { kind: 'cycle_target_min'; value: number }
  | { kind: 'cycle_reduction_pct'; value: number }
  | { kind: 'labor_hours_saved'; value: number }
  | { kind: 'saving_rub'; value: number };

export type GoalOutcome =
  /** 1. Достижимо на выбранном уровне. */
  | 'achievable'
  /** 2. Недостижимо на этом уровне, достижимо на более смелом (`bolder_level`). */
  | 'achievable_at_bolder_level'
  /** 3. Рекомендованными изменениями недостижимо ни на одном уровне, теоретическая граница допускает. */
  | 'not_by_recommendations'
  /** 4. Недостижимо даже на теоретической границе (или цель в ₽ при ставке 0). */
  | 'beyond_theoretical_limit';

export interface GoalPlanStep {
  step_id: string;
  technology: Technology;
  processing_reduction_min: number;
}

export interface GoalPlan {
  goal: Goal;
  level: AssumptionLevel;
  context: Context;
  outcome: GoalOutcome;
  bolder_level?: AssumptionLevel;
  /** Нужное сокращение активного времени, мин на заявку. */
  required_reduction_min: number;
  /** Максимум рекомендованных изменений на выбранном уровне. */
  available_reduction_min: number;
  /** Сколько не хватает; 0, если достижимо. */
  deficit_min: number;
  /** Активное время всех этапов, кроме `manual_only`, сведено к нулю. */
  theoretical_limit: { reduction_min: number; cycle_min: number };
  /** Выбранные изменения, по убыванию эффекта. Пусто, если цель недостижима. */
  steps: GoalPlanStep[];
  /** Готовый сценарий для «Применить в To-Be»; `null`, если цель недостижима. */
  scenario: Scenario | null;
  /** Крупнейшие ожидания — места для организационных изменений. */
  top_waits: { step_id: string; waiting_min: number }[];
  /** Организационные меры по узким местам ожидания (базовый уровень): сколько они сокращают цикл. */
  waiting_measures: { step_id: string; measure: string; reduction_min: number }[];
  /** Достижима ли цель по циклу, если добавить эти меры к плану; `null` — цель не по циклу или уже достижима. */
  achievable_with_waiting_measures: boolean | null;
  notes: string[];
}

// ─── Сигнатуры функций ядра ──────────────────────────────────────────────────

export type ValidateProcess = (text: string) => Result<ProcessSnapshot>;
export type ParseScenario = (text: string) => Result<Scenario>;
export type ValidateScenario = (process: ProcessSnapshot, scenario: Scenario) => Issue[];
export type ResolveContext = (process: ProcessSnapshot, scenario?: Scenario) => Context;
/** Чистая функция; вызывать только для сценария без ошибок validateScenario. */
export type ApplyScenario = (process: ProcessSnapshot, scenario: Scenario) => ToBe;
export type ComputeKpi = (steps: readonly Pick<Step, 'processing_min' | 'waiting_min'>[], context: Context) => Metrics;
/** Как и ApplyScenario — только для сценария без ошибок validateScenario. */
export type CompareKpi = (process: ProcessSnapshot, scenario: Scenario) => Comparison;
/** Запускается один раз на снимке As-Is; контекст и правки To-Be на вердикты не влияют. */
export type Analyze = (process: ProcessSnapshot) => Analysis;
export type PlanForGoal = (
  process: ProcessSnapshot,
  analysis: Analysis,
  goal: Goal,
  level: AssumptionLevel,
  context: Context,
) => GoalPlan;
export type ExportScenario = (scenario: Scenario) => string;

// ─── Служебное ───────────────────────────────────────────────────────────────

export type DeepReadonly<T> = T extends (infer U)[]
  ? readonly DeepReadonly<U>[]
  : T extends object
    ? { readonly [K in keyof T]: DeepReadonly<T[K]> }
    : T;
