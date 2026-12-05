// C3: сценарий To-Be по to_be.schema.json и TO_BE_RULES.md.
// Рекомендации, ручной ввод и файл проходят один и тот же validateScenario.
import type {
  ApplyScenario,
  CompareKpi,
  ExportScenario,
  Issue,
  ParseScenario,
  Scenario,
  StepOverride,
  ValidateScenario,
} from '../model';
import { isAutomated } from '../model';
import { parseJson } from '../json';
import { validateScenarioSchema } from '../schemas';
import { schemaIssues } from '../validate/messages';
import { computeDelta, computeKpi, isContextOverridden, resolveContext } from '../kpi';

export const parseScenario: ParseScenario = (text) => {
  const parsed = parseJson(text);
  if (!parsed.ok) return { ok: false, errors: [parsed.error] };
  if (!validateScenarioSchema(parsed.value)) {
    const errors = [...schemaIssues(validateScenarioSchema.errors, parsed.value), ...overrideShapeIssues(parsed.value)];
    return { ok: false, errors };
  }
  const scenario = parsed.value as unknown as Scenario;
  return { ok: true, value: scenario, warnings: [] };
};

/** Взаимоисключение и обязательные допущения — понятным текстом вместо `not`/`if` схемы. */
function overrideShapeIssues(value: unknown): Issue[] {
  const overrides = (value as { step_overrides?: unknown })?.step_overrides;
  if (!Array.isArray(overrides)) return [];
  const out: Issue[] = [];
  overrides.forEach((raw, i) => {
    if (raw === null || typeof raw !== 'object') return;
    const o = raw as Partial<StepOverride>;
    const where = `Изменение ${i + 1}${typeof o.step_id === 'string' ? ` (этап ${o.step_id})` : ''}`;
    const base = `/step_overrides/${i}`;
    const add = (code: string, path: string, message: string) =>
      out.push({ severity: 'error', code, message: `${where}: ${message}`, path, step_id: o.step_id });
    if (o.processing_min !== undefined && o.processing_factor !== undefined) {
      add('scenario.both_value_and_factor', `${base}/processing_factor`,
        'для активного времени заданы и значение processing_min, и множитель processing_factor. Оставьте что-то одно — применять оба нельзя.');
    }
    if (o.waiting_min !== undefined && o.waiting_factor !== undefined) {
      add('scenario.both_value_and_factor', `${base}/waiting_factor`,
        'для ожидания заданы и значение waiting_min, и множитель waiting_factor. Оставьте что-то одно — применять оба нельзя.');
    }
    if ((o.processing_min !== undefined || o.processing_factor !== undefined) && !o.processing_assumption?.trim()) {
      add('scenario.processing_assumption_required', `${base}/processing_assumption`,
        'активное время изменено, но нет объяснения допущения (processing_assumption).');
    }
    if ((o.waiting_min !== undefined || o.waiting_factor !== undefined) && !o.waiting_assumption?.trim()) {
      add('scenario.waiting_assumption_required', `${base}/waiting_assumption`,
        'ожидание изменено, но нет отдельного допущения (waiting_assumption). Сокращение ожидания не следует из автоматизации само по себе.');
    }
    if (typeof o.rationale === 'string' && o.rationale.trim() === '') {
      add('scenario.rationale_required', `${base}/rationale`, 'нет обоснования выбора технологии (rationale).');
    }
  });
  return out;
}

const newValue = (original: number, value?: number, factor?: number): number =>
  value !== undefined ? value : factor !== undefined ? original * factor : original;

export const validateScenario: ValidateScenario = (process, scenario) => {
  if (!validateScenarioSchema(scenario)) {
    return [...schemaIssues(validateScenarioSchema.errors, scenario), ...overrideShapeIssues(scenario)];
  }
  const issues: Issue[] = [];
  if (scenario.process_id !== process.process_id) {
    issues.push({
      severity: 'error',
      code: 'scenario.process_mismatch',
      message: `Сценарий относится к процессу «${scenario.process_id}», а загружен «${process.process_id}».`,
      path: '/process_id',
    });
    // Этапы чужого процесса сверять с загруженным бессмысленно.
    return issues;
  }
  // Схема пропускает строки из пробелов; для пользователя это пустое поле.
  issues.push(...overrideShapeIssues(scenario));
  const stepIndex = new Map(process.steps.map((s, i) => [s.step_id, i]));
  const seen = new Set<string>();
  scenario.step_overrides.forEach((o, i) => {
    const base = `/step_overrides/${i}`;
    const add = (severity: Issue['severity'], code: string, message: string, field = '') =>
      issues.push({ severity, code, message, path: field ? `${base}/${field}` : base, step_id: o.step_id });

    const idx = stepIndex.get(o.step_id);
    if (idx === undefined) {
      add('error', 'scenario.unknown_step', `Изменение ${i + 1}: этапа «${o.step_id}» нет в процессе.`, 'step_id');
      return;
    }
    if (seen.has(o.step_id)) {
      add('error', 'scenario.duplicate_step', `Изменение ${i + 1}: этап «${o.step_id}» уже изменён выше. Каждый этап — не больше одного раза.`, 'step_id');
      return;
    }
    seen.add(o.step_id);

    const step = process.steps[idx];
    const where = `Этап ${idx + 1} «${step.name}» (${step.step_id})`;
    const processing = newValue(step.processing_min, o.processing_min, o.processing_factor);
    const reducesActive = processing < step.processing_min;

    if (step.automation_policy === 'manual_only') {
      if (isAutomated(o.technology)) {
        add('error', 'scenario.manual_only_automation',
          `${where}: политика manual_only — этап выполняет только человек, технология «${o.technology}» недопустима. Возможны manual или none.`, 'technology');
      } else if (reducesActive && o.technology === 'none') {
        add('error', 'scenario.none_reduces_time',
          `${where}: технология none означает «улучшение не требуется», но активное время уменьшено. Для организационного изменения ручной работы выберите manual.`, 'processing_min');
      } else if (reducesActive) {
        add('warning', 'scenario.manual_only_org_hypothesis',
          `${where}: активное время ручного этапа уменьшено. Это организационная гипотеза, не автоматизация — проверьте обоснование.`, 'processing_min');
      }
    } else if (reducesActive && o.technology === 'none') {
      add('warning', 'scenario.none_with_change',
        `${where}: технология none означает «улучшение не требуется», но активное время уменьшено. Проверьте выбор технологии.`, 'technology');
    }
    if (step.automation_policy === 'human_review' && isAutomated(o.technology) && !o.human_control?.trim()) {
      add('error', 'scenario.human_control_required',
        `${where}: политика human_review — для технологии «${o.technology}» нужен конкретный человеческий контроль (human_control): кто и как проверяет результат.`, 'human_control');
    }
  });
  return issues;
};

export const applyScenario: ApplyScenario = (process, scenario) => {
  const byId = new Map(scenario.step_overrides.map((o) => [o.step_id, o]));
  return {
    process_id: process.process_id,
    context: resolveContext(process, scenario),
    steps: process.steps.map((s) => {
      const o = byId.get(s.step_id);
      return {
        ...s,
        next_steps: [...s.next_steps],
        processing_min: newValue(s.processing_min, o?.processing_min, o?.processing_factor),
        waiting_min: newValue(s.waiting_min, o?.waiting_min, o?.waiting_factor),
        original_processing_min: s.processing_min,
        original_waiting_min: s.waiting_min,
        technology: o?.technology,
        override: o,
      };
    }),
  };
};

export const compareKpi: CompareKpi = (process, scenario) => {
  const toBe = applyScenario(process, scenario);
  const context = toBe.context;
  const asIsKpi = computeKpi(process.steps, context);
  const toBeKpi = computeKpi(toBe.steps, context);
  return {
    context,
    context_overridden: isContextOverridden(process, context),
    as_is: asIsKpi,
    to_be: toBeKpi,
    delta: computeDelta(asIsKpi, toBeKpi),
  };
};

const OVERRIDE_KEYS: (keyof StepOverride)[] = [
  'step_id', 'technology', 'rationale',
  'processing_min', 'processing_factor', 'waiting_min', 'waiting_factor',
  'processing_assumption', 'waiting_assumption', 'human_control',
];

/** JSON строго по to_be.schema.json: только известные поля, без undefined. */
export const exportScenario: ExportScenario = (scenario) => {
  const pick = <T extends object>(obj: T, keys: (keyof T)[]) =>
    Object.fromEntries(keys.filter((k) => obj[k] !== undefined).map((k) => [k, obj[k]]));
  const out: Record<string, unknown> = pick(scenario, ['scenario_id', 'process_id', 'name', 'note']);
  if (scenario.comparison_context) {
    const cc = pick(scenario.comparison_context, ['monthly_volume', 'hourly_cost_rub']);
    if (Object.keys(cc).length > 0) out.comparison_context = cc;
  }
  out.step_overrides = scenario.step_overrides.map((o) => pick(o, OVERRIDE_KEYS));
  return JSON.stringify(out, null, 2);
};

/** Сценарий с заменой одного изменения этапа (редактор To-Be). */
export function withOverride(scenario: Scenario, override: StepOverride | null, stepId: string): Scenario {
  if (override && override.step_id !== stepId) {
    throw new Error(`withOverride: step_id изменения «${override.step_id}» не совпадает с «${stepId}»`);
  }
  const exists = scenario.step_overrides.some((o) => o.step_id === stepId);
  const step_overrides = !override
    ? scenario.step_overrides.filter((o) => o.step_id !== stepId)
    : exists
      ? scenario.step_overrides.map((o) => (o.step_id === stepId ? override : o))
      : [...scenario.step_overrides, override];
  return { ...scenario, step_overrides };
}

export function hasErrors(issues: readonly Issue[]): boolean {
  return issues.some((i) => i.severity === 'error');
}
