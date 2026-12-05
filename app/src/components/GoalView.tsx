import type {
  Analysis,
  AssumptionLevel,
  Context,
  GoalPlan,
  ProcessSnapshot,
} from '../core/model';
import { computeKpi, formatMinutes, formatPercent, reductionPercent, TECH_LABEL } from '../core';
import { GOAL_KINDS, GOAL_KIND_LABEL, GOAL_KIND_PLACEHOLDER, GOAL_KIND_UNIT, LEVEL_LABEL, OUTCOME_TITLE, OUTCOME_TONE, type GoalKind } from '../lib/labels';
import { formatContext, plural, safeMinutes, signedMinutes } from '../lib/format';
import { goalContextNote, goalInput, outcomeMessage, plansForLevels } from '../lib/goal';
import { FieldError } from './IssueList';
import { Icon } from './Icon';

interface GoalViewProps {
  process: ProcessSnapshot;
  analysis: Analysis;
  context: Context;
  contextOverridden: boolean;
  goalKind: GoalKind;
  goalValue: string;
  goalLevel: AssumptionLevel;
  onKindChange: (kind: GoalKind) => void;
  onValueChange: (value: string) => void;
  onLevelChange: (level: AssumptionLevel) => void;
  onApplyPlan: (plan: GoalPlan) => void;
  onOpenToBe: () => void;
}

export function GoalView({
  process,
  analysis,
  context,
  contextOverridden,
  goalKind,
  goalValue,
  goalLevel,
  onKindChange,
  onValueChange,
  onLevelChange,
  onApplyPlan,
  onOpenToBe,
}: GoalViewProps) {
  const input = goalInput(goalKind, goalValue, context);
  const plans = input.goal && input.issues.every((i) => i.severity !== 'error')
    ? plansForLevels(process, analysis, input.goal, context)
    : [];
  const selected = plans.find((p) => p.level === goalLevel);
  const plan = selected?.plan;
  const asIs = computeKpi(process.steps, context);
  // The value error sits under the field; context errors (from To-Be) are listed below the form.
  const valueIssue = input.issues.find((i) => i.path === '/goal/value' && i.severity === 'error');
  const otherGoalIssues = input.issues.filter((i) => i !== valueIssue);
  const zeroRate = goalKind === 'saving_rub' && context.hourly_cost_rub === 0;

  return (
    <div className="view" id="panel-goal" role="tabpanel" aria-labelledby="tab-goal">
      <h1 className="sr-only">Цель</h1>
      <section className="goal-form" aria-label="Параметры цели">
        <div className="field">
          <label htmlFor="goal-kind">Что улучшаем</label>
          <select
            id="goal-kind"
            value={goalKind}
            onChange={(event) => onKindChange(event.target.value as GoalKind)}
            data-testid="goal-kind"
          >
            {GOAL_KINDS.map((kind) => <option key={kind} value={kind}>{GOAL_KIND_LABEL[kind]}</option>)}
          </select>
        </div>
        <div className="field field-value">
          <label htmlFor="goal-value">Цель</label>
          <div className="input-with-unit">
            <input
              id="goal-value"
              type="text"
              inputMode="decimal"
              value={goalValue}
              onChange={(event) => onValueChange(event.target.value)}
              placeholder={GOAL_KIND_PLACEHOLDER[goalKind]}
              aria-describedby="goal-unit"
              aria-invalid={valueIssue ? true : undefined}
              data-testid="goal-value"
            />
            <span className="input-unit" id="goal-unit">{GOAL_KIND_UNIT[goalKind]}</span>
          </div>
          <FieldError issue={valueIssue} />
        </div>

        {contextOverridden && (
          <div className="note">
            <Icon name="info" size={16} />
            <span>
              Считается по условиям из To-Be: {formatContext(context.monthly_volume, context.hourly_cost_rub)}.{' '}
              <button type="button" className="btn btn-link" onClick={onOpenToBe}>Изменить</button>
            </span>
          </div>
        )}

        {zeroRate && (
          <div className="note note-warn" data-testid="goal-zero-rate">
            <Icon name="alert" size={16} />
            <span>Ставка 0 ₽/ч — цель в рублях недостижима. Выберите цель по времени или задайте ставку в To-Be.</span>
          </div>
        )}

        {otherGoalIssues.length > 0 && (
          <div className="context-errors" data-testid="goal-errors">
            {otherGoalIssues.map((issue, i) => <FieldError key={i} issue={issue} />)}
          </div>
        )}
      </section>

      {input.goal && input.issues.every((i) => i.severity !== 'error') ? (
        <>
          <section className="level-grid" role="radiogroup" aria-label="Уровень допущений" data-testid="goal-levels">
            {plans.map(({ level, plan: p, error }) => (
              <button
                key={level}
                type="button"
                role="radio"
                className={`level-card${goalLevel === level ? ' is-selected' : ''}`}
                onClick={() => onLevelChange(level)}
                aria-checked={goalLevel === level}
                data-testid={`goal-level-result-${level}`}
              >
                <span className="level-name">{LEVEL_LABEL[level]}</span>
                {error ? (
                  <span className="level-status">Ошибка расчёта</span>
                ) : p ? (
                  <span className={p.outcome === 'achievable' ? 'level-status tone-positive' : 'level-status'}>{levelStatus(p)}</span>
                ) : null}
              </button>
            ))}
          </section>

          <div className="goal-grid">
            <section className="goal-main panel" aria-label="План под цель" data-testid="goal-plan">
              {plan ? (
                <>
                  <div className={`goal-outcome tone-${OUTCOME_TONE[plan.outcome]}`} data-testid="goal-outcome">
                    <h2>
                      <Icon name={plan.outcome === 'achievable' ? 'check' : 'alert'} size={20} />
                      {zeroRate ? 'Ставка 0 ₽/ч: цель в рублях невозможна' : OUTCOME_TITLE[plan.outcome]}
                    </h2>
                    <p>{outcomeMessage(plan, context)}</p>
                    {plan.outcome === 'achievable_at_bolder_level' && plan.bolder_level && (
                      <button type="button" className="btn btn-secondary" onClick={() => onLevelChange(plan.bolder_level!)} data-testid="goal-switch-bolder">
                        Переключить на «{LEVEL_LABEL[plan.bolder_level]}»
                      </button>
                    )}
                    {plan.achievable_with_waiting_measures !== null && (
                      <div className="goal-waiting" data-testid="goal-waiting-measures">
                        <p>
                          {plan.achievable_with_waiting_measures
                            ? `${plan.outcome === 'beyond_theoretical_limit' ? 'Граница выше считается без изменения ожидания. ' : ''}Цель достижима, если применить рекомендации и добавить организационные меры по ожиданию (оба — базовый уровень):`
                            : `Даже с организационными мерами по ожиданию (базовый уровень, −${safeMinutes(plan.waiting_measures.reduce((a, w) => a + w.reduction_min, 0))}) цели не достичь:`}
                        </p>
                        <ul className="detail-list">
                          {plan.waiting_measures.map((w) => (
                            <li key={w.step_id}>
                              <strong>{process.steps.find((x) => x.step_id === w.step_id)?.name ?? w.step_id}</strong> — {w.measure}, −{safeMinutes(w.reduction_min)}
                            </li>
                          ))}
                        </ul>
                        {plan.achievable_with_waiting_measures && (
                          <p className="muted">Меры добавляются на вкладке «Анализ» у этапа, затем — «Применить рекомендации»: меры при этом сохраняются. Это организационные гипотезы, не автоматизация.</p>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="goal-metrics" data-testid="goal-metrics">
                    <GoalMetric label="Нужно сократить" value={safeMinutes(plan.required_reduction_min)} hint="Активное время на одну заявку" />
                    <GoalMetric label="Дают рекомендации" value={safeMinutes(plan.available_reduction_min)} hint={`На уровне «${LEVEL_LABEL[plan.level]}»`} />
                    <GoalMetric label="Не хватает" value={safeMinutes(plan.deficit_min)} hint="0 — цель достижима" />
                  </div>

                  {plan.steps.length > 0 && (
                    <table className="plan-table">
                      <caption className="sr-only">Минимальный план изменений</caption>
                      <thead>
                        <tr><th scope="col">Этап</th><th scope="col">Технология</th><th scope="col" className="num">Изменение</th></tr>
                      </thead>
                      <tbody>
                        {plan.steps.map((s) => {
                          const step = process.steps.find((x) => x.step_id === s.step_id);
                          return (
                            <tr key={s.step_id} data-testid={`goal-step-${s.step_id}`}>
                              <th scope="row">{step?.name ?? s.step_id}</th>
                              <td>{TECH_LABEL[s.technology]}</td>
                              <td className="num tone-better">{signedMinutes(-s.processing_reduction_min)}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  )}

                  <div>
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={() => onApplyPlan(plan)}
                      disabled={!plan.scenario}
                      title={plan.scenario ? 'Эффект — сценарная гипотеза. План меняет только активное время.' : 'Для этой цели плана нет'}
                      data-testid="goal-apply"
                    >
                      Применить в To-Be
                    </button>
                  </div>
                </>
              ) : (
                <div className="empty-inspector">
                  <Icon name="info" size={18} />
                  <p>{selected?.error ?? 'Введите цель.'}</p>
                </div>
              )}
            </section>

            <aside className="goal-side panel">
              <section className="section" aria-label="Теоретическая граница" data-testid="goal-theoretical"
                title="Минимальный цикл, если активное время всех этапов, кроме ручных по политике, свести к нулю. На практике контроль человека её не допустит.">
                <span className="label">Минимально возможный цикл</span>
                <p className="big-number">{plan ? safeMinutes(plan.theoretical_limit.cycle_min) : '—'}</p>
                {plan && (
                  <p className="muted">
                    −{safeMinutes(plan.theoretical_limit.reduction_min)} · −{formatPercent(reductionPercent(asIs.cycle_minutes, plan.theoretical_limit.cycle_min))} от As-Is
                  </p>
                )}
              </section>

              {plan && plan.top_waits.length > 0 && (
                <section className="section" aria-label="Крупнейшие ожидания" data-testid="goal-top-waits"
                  title="Ожидание план не меняет: его сокращают отдельным допущением в To-Be.">
                  <span className="label">Крупнейшие ожидания</span>
                  <ul className="top-wait-list">
                    {plan.top_waits.map((w) => {
                      const step = process.steps.find((s) => s.step_id === w.step_id);
                      return (
                        <li key={w.step_id}>
                          <span>{step?.name ?? w.step_id}</span>
                          <strong>{formatMinutes(w.waiting_min)}</strong>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              )}

              {plan && (
                <details className="disclosure" data-testid="goal-notes">
                  <summary>Ограничения плана</summary>
                  <ul className="detail-list">
                    {[...plan.notes, goalContextNote(plan)].map((note, i) => <li key={i}>{note}</li>)}
                  </ul>
                </details>
              )}
            </aside>
          </div>
        </>
      ) : (
        <section className="goal-placeholder" data-testid="goal-placeholder">
          <Icon name="info" size={18} />
          <p>Введите цель — например, сократить цикл на 20 %.</p>
        </section>
      )}
    </div>
  );
}

/** One short line per level card; the full explanation lives in the plan panel. */
function levelStatus(plan: GoalPlan): string {
  if (plan.outcome === 'achievable') {
    return plan.steps.length === 0
      ? 'Уже достигнута'
      : `Достижима · ${plan.steps.length} ${plural(plan.steps.length, 'этап', 'этапа', 'этапов')}`;
  }
  return Number.isFinite(plan.deficit_min) ? `Не хватает ${safeMinutes(plan.deficit_min)}` : 'Недостижима';
}

function GoalMetric({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <div className="stat" title={hint}>
      <span className="label">{label}</span>
      <strong>{value}</strong>
    </div>
  );
}
