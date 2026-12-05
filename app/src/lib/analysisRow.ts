import type { ProcessSnapshot, StepDecision } from '../core/model';
import { formatMinutes, formatNumber, formatPercent, isServiceRole, TECH_LABEL } from '../core';

type Step = ProcessSnapshot['steps'][number];

export interface DecisionRow {
  /** Что делаем с этапом — правая колонка списка. */
  label: string;
  /** Почему — короткая строка под названием этапа. */
  note: string;
  tone: 'change' | 'wait' | 'keep';
}

/** Строка списка в «Анализе»: решение и его причина без открытия карточки этапа. */
export function decisionRow(step: Step, decision: StepDecision, process: ProcessSnapshot): DecisionRow {
  const cycle = process.steps.reduce((a, s) => a + s.processing_min + s.waiting_min, 0);
  const waitNote = `ожидание ${formatMinutes(step.waiting_min)} – ${formatPercent(cycle > 0 ? (step.waiting_min / cycle) * 100 : null)} цикла`;

  if (decision.verdict === 'change' && decision.effect) {
    const saving = step.processing_min * (1 - decision.effect.base.processing_factor);
    const hours = (process.monthly_volume * saving) / 60;
    return {
      label: TECH_LABEL[decision.technology],
      note: `−${formatMinutes(saving)} на заявку · ${formatNumber(hours)} ч/мес${decision.waiting ? ` · ${waitNote}` : ''}`,
      tone: 'change',
    };
  }
  if (decision.waiting) {
    return { label: 'Сократить ожидание', note: capitalize(waitNote), tone: 'wait' };
  }
  return { label: 'Без изменений', note: keepReason(step, decision), tone: 'keep' };
}

function keepReason(step: Step, decision: StepDecision): string {
  if (step.automation_policy === 'manual_only') return 'Только вручную по политике';
  if (isServiceRole(step.role)) return 'Уже выполняет сервис';
  if (decision.technology === 'manual') {
    return step.action_type === 'other' ? 'Мало данных для выбора технологии' : 'Решение за человеком';
  }
  return 'Экономия ниже порога существенности';
}

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
