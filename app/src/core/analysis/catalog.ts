// Каталог правил анализа: пороги, технологии по типу действия, эффекты по уровням.
// Все значения — раскрытые гипотезы команды (docs/methodology.md), а не измеренные данные.
import type { ActionType, AssumptionLevel, Technology, TechnologyEffect } from '../model';
import { formatNumber } from '../format';

export const THRESHOLDS = {
  /** Рекомендация выдаётся, только если экономия базового уровня выше всех трёх порогов. */
  minSavingMinPerCase: 1,
  minSavingHoursMonth: 8,
  minSavingShareOfActive: 0.03,
  /** Узкое место ожидания: и абсолютный, и относительный порог. */
  waitingMinAbs: 30,
  waitingShareOfCycle: 0.25,
  /** Диагностический признак ошибок; в расчёт не входит. */
  errorRateNotice: 0.05,
  /** Условие для classic_ml как поддержки экспертного решения. */
  mlMinMonthlyVolume: 1000,
  mlMinErrorRate: 0.05,
} as const;

/** Роль «Сервис» по FIELD_GUIDE может означать автоматическую работу. */
export const isServiceRole = (role: string): boolean => role.trim().toLowerCase() === 'сервис';

export const TECH_LABEL: Record<Technology, string> = {
  manual: 'Ручная работа',
  rules_api: 'Правила и API',
  rpa: 'RPA',
  classic_ml: 'Классическое ML',
  ocr_llm_human_review: 'OCR/LLM с проверкой человеком',
  llm_assistant: 'LLM-помощник',
  template_automation: 'Шаблонная автоматизация',
  none: 'Без изменений',
};

const effect = (cautious: number, base: number, bold: number, text: string): Record<AssumptionLevel, TechnologyEffect> => {
  const mk = (f: number, level: string) => ({
    processing_factor: f,
    assumption: `${text} Уровень «${level}»: активное время × ${formatNumber(f)}. Гипотеза команды, не измеренный эффект.`,
  });
  return { cautious: mk(cautious, 'осторожно'), base: mk(base, 'базово'), bold: mk(bold, 'смело') };
};

/** Множители активного времени по уровням. Ожидание каталог не меняет никогда. */
export const EFFECTS: Partial<Record<Technology, Record<AssumptionLevel, TechnologyEffect>>> = {
  rules_api: effect(0.6, 0.4, 0.2, 'Ручной ввод, сверка или выгрузка заменяются правилами и интеграцией; остаётся разбор исключений.'),
  rpa: effect(0.7, 0.5, 0.3, 'Робот повторяет действия в интерфейсе; остаются сбои и исключения.'),
  template_automation: effect(0.6, 0.4, 0.2, 'Типовой документ или сообщение формируется по шаблону; остаётся контроль отправки.'),
  ocr_llm_human_review: effect(0.8, 0.6, 0.45, 'Данные извлекаются автоматически, сотрудник проверяет и подтверждает результат.'),
  llm_assistant: effect(0.8, 0.6, 0.4, 'LLM готовит черновик, сотрудник сверяет цифры и редактирует.'),
  classic_ml: effect(0.85, 0.7, 0.55, 'Модель ранжирует и подсвечивает случаи, решение принимает человек.'),
};

export interface Candidate {
  technology: Technology;
  /** Почему эта технология подходит типу действия. */
  why: string;
  /** Допущение о данных, без которого рекомендация не работает. */
  precondition?: string;
}

/** Основной кандидат по типу действия; ручные типы возвращают `manual`. */
export const CANDIDATES: Record<ActionType, Candidate> = {
  data_entry: {
    technology: 'rules_api',
    why: 'ввод данных из формы или системы — детерминированная операция, её заменяет интеграция',
    precondition: 'данные доступны в структурированном виде или через API',
  },
  data_lookup: {
    technology: 'rules_api',
    why: 'регулярная выгрузка из систем выполняется запросом к API или по расписанию',
    precondition: 'у систем-источников есть API или выгрузка',
  },
  rule_check: {
    technology: 'rules_api',
    why: 'проверка по заранее заданным правилам детерминирована и полностью проверяема тестами',
  },
  document_analysis: {
    technology: 'ocr_llm_human_review',
    why: 'документы неструктурированы: извлечь содержание правилами нельзя, OCR/LLM справляется, но ошибается',
  },
  reporting: {
    technology: 'llm_assistant',
    why: 'текстовые комментарии к цифрам — задача генерации текста, LLM ускоряет черновик',
  },
  notification: {
    technology: 'template_automation',
    why: 'стандартное уведомление формируется и отправляется по шаблону',
  },
  expert_judgment: {
    technology: 'manual',
    why: 'экспертное решение требует ответственности и контекста',
  },
  approval: {
    technology: 'manual',
    why: 'утверждение — ответственное решение человека',
  },
  other: {
    technology: 'manual',
    why: 'по типу действия недостаточно признаков, чтобы выбрать технологию',
  },
};

export const RISKS: Partial<Record<Technology, string[]>> = {
  rules_api: ['Правила устаревают при смене регламента — нужен владелец правил и автотесты.', 'Нужен доступ к API или структурированному источнику.'],
  rpa: ['Робот ломается при изменении интерфейса.'],
  template_automation: ['Устаревший шаблон рассылается всем — нужен владелец шаблонов.'],
  ocr_llm_human_review: ['Ошибки распознавания и выдуманные моделью значения — поэтому результат подтверждает человек.', 'В документах могут быть персональные данные: модель должна работать внутри контура.'],
  llm_assistant: ['Неточные формулировки и цифры — человек сверяет текст с исходными данными.'],
  classic_ml: ['Нужна размеченная история решений.', 'Качество модели со временем падает — нужен мониторинг.'],
};
