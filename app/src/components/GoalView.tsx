import type {
  Analysis,
  AssumptionLevel,
  Context,
  GoalPlan,
  ProcessSnapshot,
} from '../core/model';
import { computeKpi, formatMinutes, formatNumber, formatPercent, formatRub, reductionPercent, TECH_LABEL } from '../core';
import { GOAL_KINDS, GOAL_KIND_LABEL, GOAL_KIND_PLACEHOLDER, GOAL_KIND_UNIT, LEVEL_LABEL, OUTCOME_TITLE, OUTCOME_TONE, type GoalKind } from '../lib/labels';
import { formatContext, plural, safeMinutes } from '../lib/format';
import { goalContextNote, goalInput, outcomeMessage, plansForLevels } from '../lib/goal';
import { IssueList } from './IssueList';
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
  const zeroRate = goalKind === 'saving_rub' && context.hourly_cost_rub === 0;

  return (
    <div className="view" id="panel-goal" role="tabpanel" aria-labelledby="tab-goal">
      <div className="view-head">
        <div>
          <div className="eyebrow">Детерминированный план от As-Is</div>
          <h1 className="view-title">Цель</h1>
          <p className="view-sub">
            Ядро строит минимальный набор рекомендованных изменений или доказывает, что цель
            недостижима. Результат — обычный сценарий To-Be, который проходит проверку перед применением.
          </p>
        </div>
        <div className="view-actions">
          <span className="badge">{formatContext(context.monthly_volume, context.hourly_cost_rub)}</span>
          {contextOverridden && <span className="badge badge-warn">контекст изменён</span>}
          <button type="button" className="btn btn-ghost btn-small" onClick={onOpenToBe}>Условия в To-Be</button>
        </div>
      </div>

      <section className="goal-form panel" aria-label="Параметры цели">
        <div className="goal-form-grid">
          <div className="field">
            <label htmlFor="goal-kind">Тип цели</label>
            <select
              id="goal-kind"
              value={goalKind}
              onChange={(event) => onKindChange(event.target.value as GoalKind)}
              data-testid="goal-kind"
            >
              {GOAL_KINDS.map((kind) => <option key={kind} value={kind}>{GOAL_KIND_LABEL[kind]}</option>)}
            </select>
          </div>
          <div className="field">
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
                data-testid="goal-value"
              />
              <span className="input-unit" id="goal-unit">{GOAL_KIND_UNIT[goalKind]}</span>
            </div>
          </div>
          <div className="field">
            <span className="field-label" id="goal-level-label">Уровень допущений</span>
            <div className="segmented" role="radiogroup" aria-labelledby="goal-level-label">
              {(['cautious', 'base', 'bold'] as const).map((level) => (
                <button
                  key={level}
                  type="button"
                  role="radio"
                  aria-checked={goalLevel === level}
                  className={goalLevel === level ? 'segment is-active' : 'segment'}
                  onClick={() => onLevelChange(level)}
                  data-testid={`goal-level-${level}`}
                >
                  {LEVEL_LABEL[level]}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="goal-context-line">
          <span>
            Условия: {formatNumber(context.monthly_volume)} заявок/мес · {formatRub(context.hourly_cost_rub)}/ч
          </span>
          <span className="muted">As-Is: {formatContext(process.monthly_volume, process.hourly_cost_rub)}</span>
        </div>

        {zeroRate && (
          <div className="policy-note policy-note-warn" data-testid="goal-zero-rate">
            <Icon name="alert" size={15} />
            <span>Ставка равна 0 ₽/ч. Цель в рублях недостижима при любых изменениях — выберите цель по времени или задайте ставку в To-Be.</span>
          </div>
        )}

        <IssueList issues={input.issues} testId="goal-errors" />
      </section>

      {input.goal && input.issues.every((i) => i.severity !== 'error') ? (
        <>
          <section className="level-grid" aria-label="Результаты по трём уровням допущений" data-testid="goal-levels">
            {plans.map(({ level, plan: p, error }) => (
              <button
                key={level}
                type="button"
                className={`level-card${goalLevel === level ? ' is-selected' : ''}${error ? ' is-error' : ''}`}
                onClick={() => onLevelChange(level)}
                aria-pressed={goalLevel === level}
                data-testid={`goal-level-result-${level}`}
              >
                <span className="level-card-head">
                  <span className="level-name">{LEVEL_LABEL[level]}</span>
                  {p && <span className={`badge badge-${OUTCOME_TONE[p.outcome]}`}>{OUTCOME_TITLE[p.outcome]}</span>}
                </span>
                {error ? (
                  <span className="level-error">{error}</span>
                ) : p ? (
                  <>
                    <span className="level-metrics">
                      <span><strong>{safeMinutes(p.available_reduction_min)}</strong><em>доступно</em></span>
                      <span><strong>{safeMinutes(p.deficit_min)}</strong><em>дефицит</em></span>
                      <span><strong>{p.steps.length}</strong><em>{plural(p.steps.length, 'этап', 'этапа', 'этапов')} в плане</em></span>
                    </span>
                    <span className="level-foot">{outcomeMessage(p, context)}</span>
                  </>
                ) : null}
              </button>
            ))}
          </section>

          <div className="goal-grid">
            <section className="goal-main panel" aria-label="План под цель" data-testid="goal-plan">
              {plan ? (
                <>
                  <div className={`goal-outcome tone-${OUTCOME_TONE[plan.outcome]}`} data-testid="goal-outcome">
                    <div className="goal-outcome-head">
                      <span className="goal-outcome-icon"><Icon name={plan.outcome === 'achievable' ? 'check' : 'alert'} size={16} /></span>
                      <div>
                        <div className="eyebrow">Исход на уровне «{LEVEL_LABEL[plan.level]}»</div>
                        <h2>{zeroRate ? 'Ставка 0 ₽/ч: цель в рублях невозможна' : OUTCOME_TITLE[plan.outcome]}</h2>
                      </div>
                    </div>
                    <p>{outcomeMessage(plan, context)}</p>
                    {plan.outcome === 'achievable_at_bolder_level' && plan.bolder_level && (
                      <button type="button" className="btn btn-secondary btn-small" onClick={() => onLevelChange(plan.bolder_level!)} data-testid="goal-switch-bolder">
                        Переключить на «{LEVEL_LABEL[plan.bolder_level]}»
                      </button>
                    )}
                  </div>

                  <div className="goal-metrics" data-testid="goal-metrics">
                    <GoalMetric label="Нужно сократить" value={safeMinutes(plan.required_reduction_min)} hint="активное время, мин/заявку" />
                    <GoalMetric label="Доступно рекомендованными" value={safeMinutes(plan.available_reduction_min)} hint="на выбранном уровне" />
                    <GoalMetric label="Дефицит" value={safeMinutes(plan.deficit_min)} hint={Number.isFinite(plan.deficit_min) ? '0 — цель достижима' : 'невозможно при ставке 0'} />
                    <GoalMetric label="Теоретическая граница цикла" value={safeMinutes(plan.theoretical_limit.cycle_min)} hint={`максимум сокращения ${safeMinutes(plan.theoretical_limit.reduction_min)}`} />
                  </div>

                  {plan.steps.length > 0 && (
                    <div className="plan-table-wrap">
                      <table className="plan-table">
                        <caption className="sr-only">Минимальный план изменений</caption>
                        <thead>
                          <tr><th scope="col">Этап</th><th scope="col">Технология</th><th scope="col">Сокращение активного времени</th></tr>
                        </thead>
                        <tbody>
                          {plan.steps.map((s) => {
                            const step = process.steps.find((x) => x.step_id === s.step_id);
                            return (
                              <tr key={s.step_id} data-testid={`goal-step-${s.step_id}`}>
                                <th scope="row">{step?.name ?? s.step_id}<span className="metric-hint">{s.step_id}</span></th>
                                <td>{TECH_LABEL[s.technology]}</td>
                                <td className="num">{formatMinutes(s.processing_reduction_min)}</td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}

                  <div className="goal-main-foot">
                    <p className="goal-disclaimer">
                      Эффект — сценарная гипотеза, не доказанный результат. План меняет только активное
                      время; ожидание и стоимость внедрения не входят.
                    </p>
                    <div className="goal-actions">
                      <button
                        type="button"
                        className="btn btn-primary"
                        onClick={() => onApplyPlan(plan)}
                        disabled={!plan.scenario}
                        data-testid="goal-apply"
                      >
                        {plan.scenario ? 'Применить в To-Be' : 'План недостижим'}
                        {plan.scenario && <Icon name="arrow-right" size={15} />}
                      </button>
                      {plan.scenario && <span className="muted">Сценарий проверяется validateScenario перед применением</span>}
                    </div>
                  </div>
                </>
              ) : (
                <div className="empty-inspector">
                  <Icon name="info" size={18} />
                  <p>{selected?.error ?? 'Введите цель, чтобы ядро рассчитало результат.'}</p>
                </div>
              )}
            </section>

            <aside className="goal-side">
              <section className="panel goal-side-card" aria-label="Теоретическая граница" data-testid="goal-theoretical">
                <div className="eyebrow">Теоретическая граница</div>
                <p className="big-number">{plan ? safeMinutes(plan.theoretical_limit.cycle_min) : '—'}</p>
                <p className="muted">минимальный цикл, если активное время всех этапов, кроме manual_only, свести к нулю.</p>
                {plan && (
                  <p className="muted">
                    Максимум сокращения: {safeMinutes(plan.theoretical_limit.reduction_min)} · это {formatPercent(reductionPercent(asIs.cycle_minutes, plan.theoretical_limit.cycle_min))} цикла.
                    На практике контроль человека её не допустит.
                  </p>
                )}
              </section>

              <section className="panel goal-side-card" aria-label="Крупнейшие ожидания" data-testid="goal-top-waits">
                <div className="eyebrow">Крупнейшие ожидания</div>
                {plan && plan.top_waits.length > 0 ? (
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
                ) : (
                  <p className="muted">Нет ожиданий или цель ещё не рассчитана.</p>
                )}
                <p className="muted">Ожидание не входит в план: его сокращает человек отдельным допущением в To-Be.</p>
              </section>

              <section className="panel goal-side-card" aria-label="Ограничения плана" data-testid="goal-notes">
                <div className="eyebrow">Ограничения</div>
                <ul className="detail-list">
                  {plan ? [...plan.notes, goalContextNote(plan)].map((note, i) => <li key={i}>{note}</li>) : <li>Введите корректную цель.</li>}
                </ul>
              </section>
            </aside>
          </div>
        </>
      ) : (
        <section className="goal-placeholder panel" data-testid="goal-placeholder">
          <Icon name="info" size={18} />
          <div>
            <strong>Введите цель, чтобы увидеть все четыре исхода и план.</strong>
            <p>Например, сокращение цикла на 20% или целевой цикл в минутах. Ядро посчитает результат на трёх уровнях допущений.</p>
          </div>
        </section>
      )}
    </div>
  );
}

function GoalMetric({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <div className="goal-metric">
      <span className="eyebrow">{label}</span>
      <strong>{value}</strong>
      <span className="muted">{hint}</span>
    </div>
  );
}
