import type {
  ActionType,
  AssumptionLevel,
  AutomationPolicy,
  GoalOutcome,
  Technology,
} from '../core/model';

export const ACTION_LABEL: Record<ActionType, string> = {
  data_entry: 'Ввод данных',
  document_analysis: 'Разбор документов',
  rule_check: 'Проверка по правилам',
  data_lookup: 'Выгрузка данных',
  expert_judgment: 'Экспертное решение',
  approval: 'Согласование',
  notification: 'Уведомление',
  reporting: 'Подготовка отчёта',
  other: 'Другое',
};

export const POLICY_SHORT: Record<AutomationPolicy, string> = {
  allow: 'Автоматизация разрешена',
  human_review: 'С контролем человека',
  manual_only: 'Только вручную',
};

export const POLICY_TAG: Record<AutomationPolicy, string> = {
  allow: 'авто',
  human_review: 'контроль',
  manual_only: 'вручную',
};

export const LEVEL_LABEL: Record<AssumptionLevel, string> = {
  cautious: 'Осторожно',
  base: 'Базово',
  bold: 'Смело',
};

export const OUTCOME_TITLE: Record<GoalOutcome, string> = {
  achievable: 'Цель достижима',
  achievable_at_bolder_level: 'Нужен более смелый уровень',
  not_by_recommendations: 'Рекомендаций недостаточно',
  beyond_theoretical_limit: 'Цель за теоретической границей',
};

export const OUTCOME_TONE: Record<GoalOutcome, 'positive' | 'warning' | 'negative'> = {
  achievable: 'positive',
  achievable_at_bolder_level: 'warning',
  not_by_recommendations: 'warning',
  beyond_theoretical_limit: 'negative',
};

export type GoalKind = 'cycle_target_min' | 'cycle_reduction_pct' | 'labor_hours_saved' | 'saving_rub';

export const GOAL_KINDS: GoalKind[] = [
  'cycle_target_min',
  'cycle_reduction_pct',
  'labor_hours_saved',
  'saving_rub',
];

export const GOAL_KIND_LABEL: Record<GoalKind, string> = {
  cycle_target_min: 'Целевой цикл, мин',
  cycle_reduction_pct: 'Сокращение цикла, %',
  labor_hours_saved: 'Экономия трудозатрат, ч/мес',
  saving_rub: 'Экономия, ₽/мес',
};

export const GOAL_KIND_SHORT: Record<GoalKind, string> = {
  cycle_target_min: 'цикл',
  cycle_reduction_pct: 'сокращение цикла',
  labor_hours_saved: 'трудозатраты',
  saving_rub: 'рубли',
};

export const GOAL_KIND_UNIT: Record<GoalKind, string> = {
  cycle_target_min: 'мин',
  cycle_reduction_pct: '%',
  labor_hours_saved: 'ч/мес',
  saving_rub: '₽/мес',
};

export const GOAL_KIND_PLACEHOLDER: Record<GoalKind, string> = {
  cycle_target_min: 'например, 240',
  cycle_reduction_pct: 'например, 20',
  labor_hours_saved: 'например, 40',
  saving_rub: 'например, 200 000',
};

/** Compact labels for graph nodes; the inspector always shows the full core label. */
export const TECH_SHORT: Record<Technology, string> = {
  manual: 'Вручную',
  rules_api: 'Правила/API',
  rpa: 'RPA',
  classic_ml: 'ML',
  ocr_llm_human_review: 'OCR/LLM + контроль',
  llm_assistant: 'LLM',
  template_automation: 'Шаблон',
  none: 'Без изменений',
};
