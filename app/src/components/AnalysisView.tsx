import type { Analysis, ProcessSnapshot, Signal, StepDecision } from '../core/model';
import { TECH_LABEL, THRESHOLDS } from '../core';
import { formatHours, formatMinutes, formatNumber, formatPercent } from '../core';
import { factorText, formatSignalValue, plural, safeMinutes } from '../lib/format';
import { ACTION_LABEL, LEVEL_LABEL, POLICY_SHORT } from '../lib/labels';
import { Icon } from './Icon';
import { StepDescription, StepFacts, StepNav } from './Inspector';

interface AnalysisViewProps {
  process: ProcessSnapshot;
  analysis: Analysis;
  selectedStepId: string | null;
  onSelect: (stepId: string) => void;
  onApplyRecommendations: () => void;
  onKeepAsIs: () => void;
  onOpenToBe: () => void;
}

export function AnalysisView({
  process,
  analysis,
  selectedStepId,
  onSelect,
  onApplyRecommendations,
  onKeepAsIs,
  onOpenToBe,
}: AnalysisViewProps) {
  const step = process.steps.find((s) => s.step_id === selectedStepId) ?? process.steps[0];
  const decision = analysis.decisions.find((d) => d.step_id === step?.step_id);
  const improve = analysis.verdict === 'improve';
  const changes = analysis.decisions.filter((d) => d.verdict === 'change').length;
  const waits = analysis.findings.filter((f) => f.kind === 'waiting_bottleneck').length;
  const errors = analysis.findings.filter((f) => f.kind === 'error_prone').length;
  const insufficient = analysis.findings.filter((f) => f.kind === 'insufficient_data').length;

  return (
    <div className="view" id="panel-analysis" role="tabpanel" aria-labelledby="tab-analysis">
      <div className="view-head">
        <div>
          <div className="eyebrow">Правила без LLM · только As-Is</div>
          <h1 className="view-title">Анализ</h1>
          <p className="view-sub">
            Выводы считаются один раз по исходному снимку. Черновик To-Be и изменённые условия
            сравнения на вердикты не влияют.
          </p>
        </div>
        <div className="view-actions">
          {improve ? (
            <>
              <button type="button" className="btn btn-primary" onClick={onApplyRecommendations} data-testid="analysis-apply">
                Применить рекомендации (базово)
              </button>
              <button type="button" className="btn btn-secondary" onClick={onKeepAsIs} data-testid="analysis-keep">
                Оставить как есть
              </button>
            </>
          ) : (
            <button type="button" className="btn btn-primary" onClick={onKeepAsIs} data-testid="analysis-keep">
              Оставить как есть
            </button>
          )}
        </div>
      </div>

      <section className={improve ? 'verdict-banner is-improve' : 'verdict-banner is-keep'} data-testid="analysis-verdict">
        <div className="verdict-main">
          <div className={improve ? 'verdict-mark is-accent' : 'verdict-mark is-positive'}>
            <Icon name={improve ? 'arrow-right' : 'check'} size={18} />
          </div>
          <div>
            <h2>{improve ? 'Есть существенные улучшения' : 'Менять процесс не нужно'}</h2>
            <p>
              {improve
                ? `Рекомендовано изменить ${changes} из ${process.steps.length} этапов. Ожидание автоматизацией не сокращается — это отдельная гипотеза.`
                : 'По опубликованным порогам существенных проблем нет. Оставить как есть — полноценный вывод, а не отсутствие анализа.'}
            </p>
          </div>
        </div>
        <div className="verdict-facts">
          <span className="fact-pill"><strong>{changes}</strong> {plural(changes, 'изменение', 'изменения', 'изменений')}</span>
          <span className="fact-pill"><strong>{waits}</strong> {plural(waits, 'узкое ожидание', 'узких ожидания', 'узких ожиданий')}</span>
          <span className="fact-pill"><strong>{errors}</strong> {plural(errors, 'признак ошибок', 'признака ошибок', 'признаков ошибок')}</span>
          {insufficient > 0 && <span className="fact-pill"><strong>{insufficient}</strong> без данных</span>}
        </div>
        <ul className="reason-list">
          {analysis.reasons.map((reason, i) => <li key={i}>{reason}</li>)}
        </ul>
      </section>

      <div className="analysis-grid">
        <section className="analysis-main panel" aria-label="Решения по этапам" data-testid="analysis-decisions">
          <div className="analysis-list-head">
            <span className="eyebrow">Решения по этапам</span>
            <span className="muted">Нажмите на строку, чтобы увидеть признаки, пороги и ограничения</span>
          </div>
          <ul className="decision-list">
            {process.steps.map((s, index) => {
              const d = analysis.decisions.find((x) => x.step_id === s.step_id);
              if (!d) return null;
              const selected = s.step_id === selectedStepId;
              const change = d.verdict === 'change';
              return (
                <li key={s.step_id}>
                  <button
                    type="button"
                    className={`decision-row${selected ? ' is-selected' : ''}`}
                    onClick={() => onSelect(s.step_id)}
                    aria-pressed={selected}
                    data-testid={`analysis-decision-${s.step_id}`}
                  >
                    <span className="decision-index">{String(index + 1).padStart(2, '0')}</span>
                    <span className="decision-main">
                      <span className="decision-title">
                        <strong>{s.name}</strong>
                        <span className={change ? 'badge badge-accent' : 'badge'}>{change ? 'изменить' : 'оставить'}</span>
                      </span>
                      <span className="decision-meta">
                        {s.role} · {ACTION_LABEL[s.action_type]} · {TECH_LABEL[d.technology]}
                      </span>
                      <span className="decision-why">{d.problem ?? d.rationale}</span>
                    </span>
                    <span className="decision-side">
                      {d.signals.filter((sig) => sig.triggered).length > 0 && (
                        <span className="signal-count">
                          {d.signals.filter((sig) => sig.triggered).length}{' '}
                          {plural(d.signals.filter((sig) => sig.triggered).length, 'признак', 'признака', 'признаков')}
                        </span>
                      )}
                      <Icon name="chevron-right" size={15} />
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>

        <aside className="inspector panel" aria-label="Аргументы по этапу" data-testid="analysis-detail">
          <div className="inspector-head">
            <div>
              <div className="eyebrow">Аргументы решения</div>
              <div className="inspector-sub">Признак → порог → технология</div>
            </div>
            <StepNav steps={process.steps} selectedStepId={step?.step_id ?? null} onSelect={onSelect} />
          </div>
          {step && decision ? (
            <div className="inspector-body">
              <h2 className="step-title">{step.name}</h2>
              <div className="step-subline">
                <span className="id-chip">{step.step_id}</span>
                <span className="badge">{POLICY_SHORT[step.automation_policy]}</span>
              </div>
              <StepDescription step={step} />
              <StepFacts step={step} mode="as-is" totalCycle={process.steps.reduce((a, s) => a + s.processing_min + s.waiting_min, 0)} />

              <DecisionDetail decision={decision} />
            </div>
          ) : (
            <div className="inspector-body empty-inspector">
              <Icon name="info" size={18} />
              <p>Выберите этап в списке решений.</p>
            </div>
          )}
        </aside>
      </div>

      <details className="methodology panel" data-testid="methodology">
        <summary>
          <span>Пороги и алгоритм анализа</span>
          <span className="muted">раскрываются полностью</span>
        </summary>
        <div className="methodology-body">
          <div className="methodology-copy">
            <h3>Как принимается решение</h3>
            <ol>
              <li>Для типа действия выбирается кандидат технологии; для экспертного решения при объёме от {formatNumber(THRESHOLDS.mlMinMonthlyVolume)} заявок и доле ошибок от {formatPercent(THRESHOLDS.mlMinErrorRate * 100)} рассматривается классическое ML.</li>
              <li>Политика имеет приоритет: <code>manual_only</code> остаётся ручной, роль «Сервис» считается уже автоматизированной, ответственные решения человека не автоматизируются.</li>
              <li>Рекомендация выдаётся, только если базовая экономия проходит все три порога существенности одновременно.</li>
              <li>Эффект — множитель активного времени по уровню допущения. Ожидание каталог не меняет никогда.</li>
              <li>Узкое ожидание и доля ошибок — отдельные находки. Они не превращаются в автоматическое сокращение времени.</li>
              <li>Рекомендованный сценарий проходит <code>validateScenario</code> и применяется только по кнопке.</li>
            </ol>
          </div>
          <div className="threshold-grid">
            <Threshold label="Минимальная экономия" value={formatMinutes(THRESHOLDS.minSavingMinPerCase)} hint="на заявку" />
            <Threshold label="Минимальная экономия" value={formatHours(THRESHOLDS.minSavingHoursMonth)} hint="в месяц" />
            <Threshold label="Доля экономии" value={formatPercent(THRESHOLDS.minSavingShareOfActive * 100)} hint="от активного времени" />
            <Threshold label="Узкое ожидание" value={formatMinutes(THRESHOLDS.waitingMinAbs)} hint="абсолютный порог" />
            <Threshold label="Доля ожидания" value={formatPercent(THRESHOLDS.waitingShareOfCycle * 100)} hint="от цикла" />
            <Threshold label="Признак ошибок" value={formatPercent(THRESHOLDS.errorRateNotice * 100)} hint="диагностика" />
            <Threshold label="ML: объём" value={`${formatNumber(THRESHOLDS.mlMinMonthlyVolume)} заявок/мес`} hint="для экспертного решения" />
            <Threshold label="ML: ошибки" value={formatPercent(THRESHOLDS.mlMinErrorRate * 100)} hint="для экспертного решения" />
          </div>
          <p className="methodology-note">
            Пороги и множители — раскрытые гипотезы команды, не измеренный эффект. Ожидание влияет
            на цикл, но не на стоимость труда. Ручной вариант и «оставить как есть» допустимы.
          </p>
        </div>
      </details>
    </div>
  );
}

function Threshold({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <div className="threshold">
      <span className="eyebrow">{label}</span>
      <strong>{value}</strong>
      <span className="muted">{hint}</span>
    </div>
  );
}

function DecisionDetail({ decision }: { decision: StepDecision }) {
  const change = decision.verdict === 'change';
  return (
    <div className="decision-detail" data-testid="decision-detail">
      <div className="detail-verdict">
        <span className={change ? 'badge badge-accent' : 'badge'}>{change ? 'Изменить' : 'Оставить'}</span>
        <span className="detail-tech">{TECH_LABEL[decision.technology]}</span>
      </div>
      {decision.problem && <p className="detail-problem">{decision.problem}</p>}
      <p>{decision.rationale}</p>

      <div className="detail-section">
        <h3>Признаки и пороги</h3>
        <table className="signal-table">
          <thead>
            <tr><th scope="col">Признак</th><th scope="col">Значение</th><th scope="col">Порог</th><th scope="col">Статус</th></tr>
          </thead>
          <tbody>
            {decision.signals.map((signal) => <SignalRow key={signal.id} signal={signal} />)}
          </tbody>
        </table>
      </div>

      {decision.effect && (
        <div className="detail-section">
          <h3>Эффект по уровням</h3>
          <div className="effect-levels">
            {(['cautious', 'base', 'bold'] as const).map((level) => (
              <div key={level} className={level === 'base' ? 'effect-level is-base' : 'effect-level'}>
                <span className="effect-level-name">{LEVEL_LABEL[level]}</span>
                <strong>{factorText(decision.effect![level].processing_factor)}</strong>
                <span className="effect-level-note">{decision.effect![level].assumption}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {decision.rejected.length > 0 && (
        <div className="detail-section">
          <h3>Отвергнутые альтернативы</h3>
          <ul className="detail-list rejected-list">
            {decision.rejected.map((r) => (
              <li key={r.technology}><strong>{TECH_LABEL[r.technology]}</strong> — {r.reason}</li>
            ))}
          </ul>
        </div>
      )}

      {decision.risks.length > 0 && (
        <div className="detail-section">
          <h3>Риски</h3>
          <ul className="detail-list">
            {decision.risks.map((r, i) => <li key={i}>{r}</li>)}
          </ul>
        </div>
      )}

      <div className="detail-section">
        <h3>Ограничения</h3>
        <ul className="detail-list">
          {decision.constraints.map((c, i) => <li key={i}>{c}</li>)}
        </ul>
      </div>

      {decision.human_control && (
        <div className="detail-section human-control-block">
          <h3><Icon name="check" size={14} /> Контроль человека</h3>
          <p>{decision.human_control}</p>
        </div>
      )}

      {decision.assumptions.length > 0 && (
        <div className="detail-section">
          <h3>Допущения</h3>
          <ul className="detail-list">
            {decision.assumptions.map((a, i) => <li key={i}>{a}</li>)}
          </ul>
        </div>
      )}
    </div>
  );
}

function SignalRow({ signal }: { signal: Signal }) {
  return (
    <tr>
      <th scope="row">{signal.label}</th>
      <td title={formatSignalValue(signal)}>{formatSignalValue(signal)}</td>
      <td>{signal.threshold !== undefined ? formatThreshold(signal) : <span className="muted">—</span>}</td>
      <td>
        {signal.threshold === undefined ? (
          <span className="muted">справочно</span>
        ) : signal.triggered ? (
          <span className="signal-state is-met"><Icon name="check" size={12} /> пройден</span>
        ) : (
          <span className="signal-state">ниже</span>
        )}
      </td>
    </tr>
  );
}

function formatThreshold(signal: Signal): string {
  if (signal.threshold === undefined) return '—';
  switch (signal.unit) {
    case 'min':
      return safeMinutes(signal.threshold);
    case 'hours_month':
      return formatHours(signal.threshold);
    case 'share':
    case 'rate':
      return formatPercent(signal.threshold * 100);
  }
}
