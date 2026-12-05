// C4: объяснимый анализ по правилам из docs/methodology.md.
// Работает только по полям этапа (тип действия, политика, роль, минуты, error_rate),
// никогда по идентификаторам и названиям. Запускается на снимке As-Is с исходными объёмом и ставкой.
import type {
  Analysis,
  Analyze,
  Finding,
  ProcessSnapshot,
  RejectedAlternative,
  Signal,
  StepDecision,
  StepOverride,
  Technology,
} from '../model';
import { isAutomated } from '../model';
import { formatNumber, formatPercent } from '../format';
import { CANDIDATES, EFFECTS, RISKS, TECH_LABEL, THRESHOLDS, isServiceRole } from './catalog';

type S = ProcessSnapshot['steps'][number];

interface StepFacts {
  activeShare: number;
  hoursMonth: number;
  waitingShare: number;
  savingMin: number;
  savingHours: number;
  savingShare: number;
}

const pct = (v: number) => formatPercent(v * 100);
/** Два знака — чтобы у порога не было «3,0 % меньше 3,0 %». */
const pct2 = (v: number) => `${formatNumber(v * 100)} %`;
const min = (v: number) => `${formatNumber(v)} мин`;
const hrs = (v: number) => `${formatNumber(v)} ч/мес`;
const vol = (v: number) => `${formatNumber(v)} заявок/мес`;

export const POLICY_RU = {
  allow: 'автоматизация разрешена (allow)',
  human_review: 'автоматизация только с проверкой человеком (human_review)',
  manual_only: 'только вручную (manual_only)',
} as const;

function mlApplies(step: S, volume: number): boolean {
  return (
    step.action_type === 'expert_judgment' &&
    step.automation_policy !== 'manual_only' &&
    volume >= THRESHOLDS.mlMinMonthlyVolume &&
    (step.error_rate ?? 0) >= THRESHOLDS.mlMinErrorRate
  );
}

function chooseTechnology(step: S, volume: number): Technology {
  return mlApplies(step, volume) ? 'classic_ml' : CANDIDATES[step.action_type].technology;
}

function facts(step: S, tech: Technology, totals: { active: number; cycle: number }, volume: number): StepFacts {
  const baseFactor = EFFECTS[tech]?.base.processing_factor ?? 1;
  const savingMin = step.processing_min - step.processing_min * baseFactor;
  return {
    activeShare: totals.active > 0 ? step.processing_min / totals.active : 0,
    hoursMonth: (volume * step.processing_min) / 60,
    waitingShare: totals.cycle > 0 ? step.waiting_min / totals.cycle : 0,
    savingMin,
    savingHours: (volume * savingMin) / 60,
    savingShare: totals.active > 0 ? savingMin / totals.active : 0,
  };
}

function signals(step: S, f: StepFacts): Signal[] {
  const out: Signal[] = [
    { id: 'saving_min', label: 'Экономия активного времени (базово), мин на заявку', value: f.savingMin, unit: 'min', threshold: THRESHOLDS.minSavingMinPerCase, triggered: f.savingMin >= THRESHOLDS.minSavingMinPerCase },
    { id: 'saving_hours', label: 'Экономия трудозатрат (базово), ч/мес', value: f.savingHours, unit: 'hours_month', threshold: THRESHOLDS.minSavingHoursMonth, triggered: f.savingHours >= THRESHOLDS.minSavingHoursMonth },
    { id: 'saving_share', label: 'Доля экономии в активном времени процесса', value: f.savingShare, unit: 'share', threshold: THRESHOLDS.minSavingShareOfActive, triggered: f.savingShare >= THRESHOLDS.minSavingShareOfActive },
    { id: 'active_share', label: 'Доля этапа в активном времени', value: f.activeShare, unit: 'share', triggered: false },
    { id: 'hours_month', label: 'Трудозатраты этапа, ч/мес', value: f.hoursMonth, unit: 'hours_month', triggered: false },
    { id: 'waiting_min', label: 'Ожидание, мин на заявку', value: step.waiting_min, unit: 'min', threshold: THRESHOLDS.waitingMinAbs, triggered: step.waiting_min >= THRESHOLDS.waitingMinAbs },
    { id: 'waiting_share', label: 'Доля ожидания этапа в цикле', value: f.waitingShare, unit: 'share', threshold: THRESHOLDS.waitingShareOfCycle, triggered: f.waitingShare >= THRESHOLDS.waitingShareOfCycle },
  ];
  if (step.error_rate !== undefined) {
    out.push({ id: 'error_rate', label: 'Доля ошибок (диагностика, в расчёт не входит)', value: step.error_rate, unit: 'rate', threshold: THRESHOLDS.errorRateNotice, triggered: step.error_rate >= THRESHOLDS.errorRateNotice });
  }
  return out;
}

/** Непройденные пороги существенности со значениями. */
function failedThresholds(f: StepFacts): string[] {
  const out: string[] = [];
  if (f.savingMin < THRESHOLDS.minSavingMinPerCase) out.push(`экономия ${min(f.savingMin)} на заявку меньше ${min(THRESHOLDS.minSavingMinPerCase)}`);
  if (f.savingHours < THRESHOLDS.minSavingHoursMonth) out.push(`экономия ${hrs(f.savingHours)} меньше ${hrs(THRESHOLDS.minSavingHoursMonth)}`);
  if (f.savingShare < THRESHOLDS.minSavingShareOfActive) out.push(`доля экономии ${pct2(f.savingShare)} активного времени меньше ${pct2(THRESHOLDS.minSavingShareOfActive)}`);
  return out;
}

const isSignificant = (f: StepFacts) =>
  f.savingMin >= THRESHOLDS.minSavingMinPerCase &&
  f.savingHours >= THRESHOLDS.minSavingHoursMonth &&
  f.savingShare >= THRESHOLDS.minSavingShareOfActive;

const isWaitingBottleneck = (step: S, f: StepFacts) =>
  step.waiting_min >= THRESHOLDS.waitingMinAbs && f.waitingShare >= THRESHOLDS.waitingShareOfCycle;

function humanControl(step: S, tech: Technology): string | undefined {
  const role = step.role;
  switch (tech) {
    case 'ocr_llm_human_review':
      return `${role} проверяет и подтверждает извлечённые данные до их дальнейшего использования; спорные документы разбирает вручную.`;
    case 'llm_assistant':
      return `${role} сверяет черновик с исходными цифрами и утверждает текст перед отправкой.`;
    case 'classic_ml':
      return `${role} принимает решение сам; модель только ранжирует случаи и подсвечивает риски.`;
    default:
      return step.automation_policy === 'human_review' && isAutomated(tech)
        ? `${role} подтверждает результат автоматической обработки; исключения разбирает вручную.`
        : undefined;
  }
}

function rejectedFor(step: S, chosen: Technology, f: StepFacts, volume: number, reason: 'change' | 'policy' | 'service' | 'threshold' | 'manual_type'): RejectedAlternative[] {
  const out: RejectedAlternative[] = [];
  const add = (technology: Technology, why: string) => {
    if (technology !== chosen && !out.some((r) => r.technology === technology)) out.push({ technology, reason: why });
  };
  if (reason === 'policy') {
    for (const t of ['rules_api', 'rpa', 'template_automation', 'ocr_llm_human_review', 'llm_assistant', 'classic_ml'] as Technology[]) {
      add(t, 'Запрещено политикой «только вручную» (manual_only): этап выполняет человек.');
    }
    return out;
  }
  if (reason === 'service') {
    const cand = CANDIDATES[step.action_type].technology;
    if (isAutomated(cand)) add(cand, 'Этап уже выполняет сервис: повторно автоматизировать нечего.');
    if (cand !== 'llm_assistant') add('llm_assistant', 'Работа уже выполняется автоматически; генеративная модель её не улучшит.');
    return out;
  }
  if (reason === 'threshold') {
    const cand = chooseTechnology(step, volume);
    add(cand, `Ниже порога существенности (гипотеза команды): ${failedThresholds(f).join('; ')}.`);
    if (cand !== 'llm_assistant') add('llm_assistant', 'Нет задачи, где генеративная модель дала бы значимый выигрыш.');
    return out;
  }
  if (reason === 'manual_type' && step.action_type === 'other') {
    for (const t of ['rules_api', 'llm_assistant', 'classic_ml'] as Technology[]) {
      add(t, 'Недостаточно признаков: тип действия не указан, выбрать технологию обоснованно нельзя.');
    }
    return out;
  }
  if (reason === 'manual_type') {
    add('llm_assistant', 'Ответственное решение не передаётся генеративной модели.');
    if (step.action_type === 'expert_judgment') {
      add('classic_ml', `ML-поддержка рассматривается при объёме от ${vol(THRESHOLDS.mlMinMonthlyVolume)} и доле ошибок от ${pct(THRESHOLDS.mlMinErrorRate)} и при наличии размеченной истории; здесь ${vol(volume)} и ${step.error_rate === undefined ? 'доля ошибок не указана' : `доля ошибок ${pct(step.error_rate)}`}${step.automation_policy === 'manual_only' ? ', а политика — только вручную' : ''}.`);
    } else {
      add('classic_ml', 'Нет признаков массовой классификации и размеченной истории решений.');
    }
    add('rules_api', 'Решение не сводится к фиксированным правилам.');
    return out;
  }
  // reason === 'change'
  add('manual', `Ручная работа сохраняет ${hrs(f.savingHours)} трудозатрат, которые можно высвободить.`);
  if (chosen === 'rules_api') {
    add('rpa', 'Робот в интерфейсе хрупок; при наличии API или структурированного источника интеграция надёжнее.');
    add('llm_assistant', 'Задача детерминирована: правила дешевле, воспроизводимы и проверяются тестами, LLM — нет.');
    add('classic_ml', 'Нет размеченной истории и задачи классификации: правила уже дают точный ответ.');
  } else if (chosen === 'template_automation') {
    add('llm_assistant', 'Сообщение стандартное: шаблон предсказуем, генерация текста не нужна.');
    add('rpa', 'Отправка по шаблону через интеграцию проще и надёжнее робота.');
  } else if (chosen === 'ocr_llm_human_review') {
    add('rules_api', 'Содержание документов не извлекается фиксированными правилами.');
    add('llm_assistant', 'Без OCR и проверки человеком нельзя гарантировать корректность данных.');
    add('classic_ml', 'Нет размеченной выборки документов для обучения модели.');
  } else if (chosen === 'llm_assistant') {
    add('template_automation', 'Шаблон не объяснит отклонения своими словами; подходит, только если комментарии типовые.');
    add('rules_api', 'Цифры собираются правилами, но текст объяснения — нет.');
  } else if (chosen === 'classic_ml') {
    add('llm_assistant', 'Ответственное решение не передаётся генеративной модели.');
    add('rules_api', 'Решение не сводится к фиксированным правилам.');
  }
  return out;
}

function decide(step: S, totals: { active: number; cycle: number }, volume: number): { decision: StepDecision; findings: Finding[] } {
  const tech = chooseTechnology(step, volume);
  const f = facts(step, tech, totals, volume);
  const sig = signals(step, f);
  const findings: Finding[] = [];
  const policyText = `Политика этапа: ${POLICY_RU[step.automation_policy]}.`;

  if (isWaitingBottleneck(step, f)) {
    findings.push({
      kind: 'waiting_bottleneck',
      step_id: step.step_id,
      title: `Заявка ждёт ${min(step.waiting_min)} — ${pct(f.waitingShare)} всего цикла. Автоматизация работы это ожидание не сокращает; нужна организационная гипотеза (очередь, регламент, сроки), которую вводит человек с отдельным допущением.`,
      evidence: sig.filter((s) => s.id === 'waiting_min' || s.id === 'waiting_share'),
    });
  }
  if (step.error_rate !== undefined && step.error_rate >= THRESHOLDS.errorRateNotice) {
    findings.push({
      kind: 'error_prone',
      step_id: step.step_id,
      title: `Доля ошибок ${pct(step.error_rate)} — диагностический признак: нужен контроль качества. В расчёт трудозатрат не входит.`,
      evidence: sig.filter((s) => s.id === 'error_rate'),
    });
  }

  const base = {
    step_id: step.step_id,
    signals: sig,
    constraints: [policyText, 'Структура процесса и связи этапов не меняются.'],
  };

  if (step.automation_policy === 'manual_only') {
    return {
      findings,
      decision: {
        ...base, verdict: 'keep', technology: 'manual',
        rationale: 'Политика «только вручную» (manual_only): этап выполняет человек. Ожидание можно сокращать только организационной гипотезой.',
        rejected: rejectedFor(step, 'manual', f, volume, 'policy'), risks: [], assumptions: [],
      },
    };
  }
  if (isServiceRole(step.role)) {
    return {
      findings,
      decision: {
        ...base, verdict: 'keep', technology: 'none',
        rationale: `Роль «Сервис»: этап считаем уже автоматизированным, улучшение не требуется. Его ${min(step.processing_min)} на заявку учитываются в KPI как есть.${step.processing_min >= THRESHOLDS.minSavingMinPerCase && f.hoursMonth >= THRESHOLDS.minSavingHoursMonth ? ' Время заметное — проверьте, действительно ли этап выполняется автоматически.' : ''}`,
        rejected: rejectedFor(step, 'none', f, volume, 'service'), risks: [], assumptions: [],
      },
    };
  }
  if (tech === 'manual') {
    if (step.action_type === 'other') {
      findings.push({ kind: 'insufficient_data', step_id: step.step_id, title: 'Тип действия «other»: признаков для выбора технологии недостаточно.', evidence: [] });
    }
    return {
      findings,
      decision: {
        ...base, verdict: 'keep', technology: 'manual',
        rationale: `Оставить ручным: ${CANDIDATES[step.action_type].why}.`,
        rejected: rejectedFor(step, 'manual', f, volume, 'manual_type'), risks: [], assumptions: [],
      },
    };
  }
  if (!isSignificant(f)) {
    return {
      findings,
      decision: {
        ...base, verdict: 'keep', technology: 'none',
        rationale: `Улучшение не требуется — ниже порога существенности (гипотеза команды): ${failedThresholds(f).join('; ')}.`,
        rejected: rejectedFor(step, 'none', f, volume, 'threshold'), risks: [], assumptions: [],
      },
    };
  }

  const cand = CANDIDATES[step.action_type];
  const eff = EFFECTS[tech]!;
  findings.push({
    kind: 'active_hotspot',
    step_id: step.step_id,
    title: `Ручная работа ${min(step.processing_min)} на заявку (${pct(f.activeShare)} активного времени, ${hrs(f.hoursMonth)}). Технология «${TECH_LABEL[tech]}» может высвободить около ${hrs(f.savingHours)} — при базовом допущении.`,
    evidence: sig.filter((s) => s.id.startsWith('saving') || s.id === 'active_share' || s.id === 'hours_month'),
  });
  const why = tech === 'classic_ml'
    ? `массовые однотипные решения (${vol(volume)}) с заметной долей ошибок — модель подсвечивает риски, решение за человеком`
    : cand.why;
  return {
    findings,
    decision: {
      ...base,
      verdict: 'change',
      technology: tech,
      problem: `Много ручной работы: ${min(step.processing_min)} на заявку, ${hrs(f.hoursMonth)}.`,
      rationale: `${TECH_LABEL[tech]}: ${why}.`,
      rejected: rejectedFor(step, tech, f, volume, 'change'),
      risks: RISKS[tech] ?? [],
      constraints: [...base.constraints, 'Ожидание этой рекомендацией не уменьшается.'],
      human_control: humanControl(step, tech),
      assumptions: [
        eff.base.assumption,
        ...(cand.precondition && tech !== 'classic_ml' ? [`Предусловие: ${cand.precondition}.`] : []),
        ...(tech === 'classic_ml' ? ['Предусловие: есть размеченная история решений.'] : []),
      ],
      effect: eff,
    },
  };
}

/** Изменение этапа для сценария: эффект выбранного уровня, ожидание не трогается. */
export function overrideFor(d: StepDecision, level: 'cautious' | 'base' | 'bold' = 'base'): StepOverride {
  if (d.verdict === 'change' && d.effect) {
    return {
      step_id: d.step_id,
      technology: d.technology,
      rationale: d.rationale,
      processing_factor: d.effect[level].processing_factor,
      processing_assumption: d.effect[level].assumption,
      ...(d.human_control ? { human_control: d.human_control } : {}),
    };
  }
  return { step_id: d.step_id, technology: d.technology, rationale: d.rationale };
}

export const analyze: Analyze = (process) => {
  const active = process.steps.reduce((a, s) => a + s.processing_min, 0);
  const waiting = process.steps.reduce((a, s) => a + s.waiting_min, 0);
  const totals = { active, cycle: active + waiting };
  const decisions: StepDecision[] = [];
  const findings: Finding[] = [];
  for (const step of process.steps) {
    const r = decide(step, totals, process.monthly_volume);
    decisions.push(r.decision);
    findings.push(...r.findings);
  }
  const problems = findings.filter((f) => f.kind === 'active_hotspot' || f.kind === 'waiting_bottleneck');
  const changes = decisions.filter((d) => d.verdict === 'change').length;
  const waits = findings.filter((f) => f.kind === 'waiting_bottleneck').length;
  const reasons = problems.length > 0
    ? [
        `Рекомендовано изменить этапов: ${changes} из ${process.steps.length}.`,
        ...(waits > 0 ? [`Узких мест ожидания: ${waits}. Их сокращение — организационная гипотеза, не автоматизация.`] : []),
      ]
    : keepReasons(process, decisions);
  const analysis: Analysis = {
    process_id: process.process_id,
    verdict: problems.length > 0 ? 'improve' : 'keep_as_is',
    reasons,
    findings,
    decisions,
    recommended: {
      scenario_id: `recommended-${process.process_id}`,
      process_id: process.process_id,
      name: 'Рекомендации (базовое допущение)',
      note: 'Сценарий сформирован правилами анализа. Эффект — гипотеза, не подтверждённый результат. Ожидание не изменено.',
      step_overrides: decisions.map((d) => overrideFor(d, 'base')),
    },
  };
  return analysis;
};

/** Причины вывода «оставить как есть» — из фактических решений по этапам. */
function keepReasons(process: ProcessSnapshot, decisions: readonly StepDecision[]): string[] {
  const count = { policy: 0, human: 0, other: 0, service: 0, threshold: 0 };
  process.steps.forEach((s, i) => {
    const d = decisions[i];
    if (s.automation_policy === 'manual_only') count.policy++;
    else if (isServiceRole(s.role)) count.service++;
    else if (s.action_type === 'other') count.other++;
    else if (d.technology === 'manual') count.human++;
    else count.threshold++;
  });
  const out: string[] = [];
  if (count.service) out.push(`Этапов, которые уже выполняет сервис: ${count.service}.`);
  if (count.policy) out.push(`Этапов, которые по политике выполняются только вручную: ${count.policy}.`);
  if (count.human) out.push(`Этапов с ответственным решением человека: ${count.human}.`);
  if (count.other) out.push(`Этапов без признаков для выбора технологии (тип «other»): ${count.other}.`);
  if (count.threshold) out.push(`Этапов, где экономия ниже порога существенности: ${count.threshold}.`);
  out.push(`Нет ожиданий одновременно от ${min(THRESHOLDS.waitingMinAbs)} и от ${pct(THRESHOLDS.waitingShareOfCycle)} цикла.`);
  out.push('Существенных проблем по данным нет — менять процесс не нужно.');
  return out;
}
