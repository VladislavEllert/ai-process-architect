import { useEffect, useRef, type ReactNode } from 'react';
import type { Analysis, ProcessSnapshot, Scenario, Signal, StepDecision } from '../core/model';
import { TECH_LABEL, THRESHOLDS, hasWaitingMeasure } from '../core';
import { formatHours, formatMinutes, formatNumber, formatPercent } from '../core';
import { factorText, formatSignalValue, plural, safeMinutes, speedupText } from '../lib/format';
import { LEVEL_LABEL } from '../lib/labels';
import { decisionRow } from '../lib/analysisRow';
import { Icon } from './Icon';
import { InspectorShell } from './Inspector';

interface AnalysisViewProps {
  process: ProcessSnapshot;
  analysis: Analysis;
  selectedStepId: string | null;
  onSelect: (stepId: string) => void;
  onApplyRecommendations: () => void;
  onKeepAsIs: () => void;
  onOpenToBe: () => void;
  scenario: Scenario | null;
  onAddWaitingMeasure: (stepId: string) => void;
}

export function AnalysisView({
  process,
  analysis,
  selectedStepId,
  onSelect,
  onApplyRecommendations,
  onKeepAsIs,
  scenario,
  onAddWaitingMeasure,
}: AnalysisViewProps) {
  const step = process.steps.find((s) => s.step_id === selectedStepId) ?? process.steps[0];
  const decision = analysis.decisions.find((d) => d.step_id === step?.step_id);
  const improve = analysis.verdict === 'improve';
  const changes = analysis.decisions.filter((d) => d.verdict === 'change').length;
  const waits = analysis.findings.filter((f) => f.kind === 'waiting_bottleneck').length;
  const errors = analysis.findings.filter((f) => f.kind === 'error_prone').length;
  const insufficient = analysis.findings.filter((f) => f.kind === 'insufficient_data').length;
  const summary = [
    improve
      ? `Изменить ${changes} из ${process.steps.length} ${plural(process.steps.length, 'этапа', 'этапов', 'этапов')}`
      : process.steps.length === 1
        ? 'Этап остаётся без изменений'
        : `Все ${process.steps.length} ${plural(process.steps.length, 'этап', 'этапа', 'этапов')} остаются без изменений`,
    waits > 0 ? `${waits} ${plural(waits, 'долгое ожидание', 'долгих ожидания', 'долгих ожиданий')}` : null,
    errors > 0 ? `${errors} ${plural(errors, 'этап', 'этапа', 'этапов')} с ошибками` : null,
    insufficient > 0 ? `${insufficient} без данных` : null,
  ].filter(Boolean).join(' · ');

  return (
    <div className="view" id="panel-analysis" role="tabpanel" aria-labelledby="tab-analysis">
      <h1 className="sr-only">Анализ</h1>
      <div className="analysis-grid">
        <div className="analysis-col">
          <section className="page-head verdict-card panel" data-testid="analysis-verdict" title={analysis.reasons.join('\n')}>
            <div>
              <h2>{improve ? 'Есть что улучшить' : 'Менять процесс не нужно'}</h2>
              <p>{summary}</p>
            </div>
            <div className="page-actions">
              {improve ? (
                <>
                  <button type="button" className="btn btn-secondary" onClick={onKeepAsIs} data-testid="analysis-keep">
                    Оставить как есть
                  </button>
                  <button type="button" className="btn btn-primary" onClick={onApplyRecommendations} data-testid="analysis-apply" title="Применить рекомендации на базовом уровне допущений">
                    Применить рекомендации
                  </button>
                </>
              ) : (
                <button type="button" className="btn btn-primary" onClick={onKeepAsIs} data-testid="analysis-keep">
                  Оставить как есть
                </button>
              )}
            </div>
          </section>
        <section className="analysis-main panel" aria-label="Решения по этапам" data-testid="analysis-decisions">
          <ul className="decision-list">
            {process.steps.map((s, index) => {
              const d = analysis.decisions.find((x) => x.step_id === s.step_id);
              if (!d) return null;
              const selected = s.step_id === step?.step_id;
              const row = decisionRow(s, d, process);
              return (
                <li key={s.step_id}>
                  <button
                    type="button"
                    className={`decision-row${selected ? ' is-selected' : ''}`}
                    onClick={() => onSelect(s.step_id)}
                    aria-pressed={selected}
                    data-testid={`analysis-decision-${s.step_id}`}
                  >
                    <span className="decision-index">{index + 1}</span>
                    <span className="decision-text">
                      <span className="decision-name">{s.name}</span>
                      <span className="decision-note">{row.note}</span>
                    </span>
                    <span className={`decision-tech is-${row.tone}`}>{row.label}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>

        </div>

        <InspectorShell
          label="Аргументы по этапу"
          steps={process.steps}
          selectedStepId={step?.step_id ?? null}
          onSelect={onSelect}
          testId="analysis-detail"
          scroll
        >
          {step && decision ? (
            <div className="inspector-body">
              <DecisionDetail
                key={decision.step_id}
                decision={decision}
                waitingAdded={hasWaitingMeasure(scenario?.step_overrides.find((o) => o.step_id === decision.step_id), decision)}
                onAddWaitingMeasure={() => onAddWaitingMeasure(decision.step_id)}
              />
            </div>
          ) : (
            <div className="inspector-body empty-inspector">
              <Icon name="info" size={18} />
              <p>Выберите этап в списке.</p>
            </div>
          )}
        </InspectorShell>
      </div>

      <details className="methodology disclosure" data-testid="methodology">
        <summary>Как работает анализ: правила и пороги</summary>
        <div className="methodology-body">
          <ol>
            <li>Для типа действия выбирается кандидат технологии; для экспертного решения при объёме от {formatNumber(THRESHOLDS.mlMinMonthlyVolume)} заявок и доле ошибок от {formatPercent(THRESHOLDS.mlMinErrorRate * 100)} рассматривается классическое ML.</li>
            <li>Политика имеет приоритет: <code>manual_only</code> остаётся ручной, роль «Сервис» считается уже автоматизированной, ответственные решения человека не автоматизируются.</li>
            <li>Рекомендация выдаётся, только если базовая экономия проходит оба порога существенности: часы в месяц и доля в активном времени (при экономии от {formatNumber(THRESHOLDS.shareWaivedFromHoursMonth)} ч/мес доля не нужна). Минуты на заявку не порог — в массовом процессе и минута даёт сотни часов.</li>
            <li>Кандидат для типа действия — самая простая технология, которая с ним справляется: правила и шаблоны там, где задача детерминирована; OCR, LLM и ML — только для неструктурированного текста и массовых решений. Сложность внедрения названа в обосновании.</li>
            <li>Эффект — множитель активного времени по уровню допущения. Автоматизация ожидание не меняет.</li>
            <li>Для долгого ожидания предлагается организационная мера по типу действия (сроки, очередь, комплектность). В рекомендации она не входит: человек добавляет её отдельной гипотезой.</li>
            <li>На этапах, которые остаются за человеком, система подсказывает, что ему подготовить; время этапа при этом не сокращается.</li>
            <li>Пороги и множители — раскрытые гипотезы команды, не измеренный эффект. Рекомендованный сценарий проверяется и применяется только по кнопке.</li>
          </ol>
          <dl className="facts">
            <Threshold label="Экономия в месяц" value={formatHours(THRESHOLDS.minSavingHoursMonth)} />
            <Threshold label="Доля от активного" value={formatPercent(THRESHOLDS.minSavingShareOfActive * 100)} />
            <Threshold label="Доля не нужна от" value={formatHours(THRESHOLDS.shareWaivedFromHoursMonth)} />
            <Threshold label="Долгое ожидание" value={formatMinutes(THRESHOLDS.waitingMinAbs)} />
            <Threshold label="Доля ожидания в цикле" value={formatPercent(THRESHOLDS.waitingShareOfCycle * 100)} />
            <Threshold label="Признак ошибок" value={formatPercent(THRESHOLDS.errorRateNotice * 100)} />
            <Threshold label="ML: объём, заявок/мес" value={formatNumber(THRESHOLDS.mlMinMonthlyVolume)} />
            <Threshold label="ML: доля ошибок" value={formatPercent(THRESHOLDS.mlMinErrorRate * 100)} />
          </dl>
        </div>
      </details>

    </div>
  );
}

function Threshold({ label, value }: { label: string; value: string }) {
  return (
    <div className="fact">
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <details className="detail-block disclosure">
      <summary>{title}</summary>
      <div className="detail-block-body">{children}</div>
    </details>
  );
}

function SubList({ title, items }: { title: string; items: ReactNode[] }) {
  if (items.length === 0) return null;
  return (
    <div className="detail-sub">
      <span className="section-title">{title}</span>
      <ul className="detail-list">{items.map((item, i) => <li key={i}>{item}</li>)}</ul>
    </div>
  );
}

function DecisionDetail({ decision, waitingAdded, onAddWaitingMeasure }: { decision: StepDecision; waitingAdded: boolean; onAddWaitingMeasure: () => void }) {
  const change = decision.verdict === 'change';
  const statusRef = useRef<HTMLParagraphElement | null>(null);
  const wasAdded = useRef(waitingAdded);
  useEffect(() => {
    // The button disappears after a click: keep keyboard focus on the status that replaced it.
    if (waitingAdded && !wasAdded.current) statusRef.current?.focus();
    wasAdded.current = waitingAdded;
  }, [waitingAdded]);
  const hasMore = decision.rejected.length + decision.risks.length + decision.constraints.length + decision.assumptions.length > 0;
  return (
    <div className="decision-detail" data-testid="decision-detail">
      <div className="section">
        <span className="label">{change ? 'Рекомендация' : 'Решение'}</span>
        <span className="decision-verdict">{change ? TECH_LABEL[decision.technology] : decision.waiting ? 'Сократить ожидание' : 'Оставить как есть'}</span>
      </div>
      {decision.problem && <p className="detail-problem">{decision.problem}</p>}
      <p className="detail-rationale">{decision.rationale}</p>

      {decision.human_control && (
        <div className="human-control section">
          <span className="section-title">Контроль человека</span>
          <p>{decision.human_control}</p>
        </div>
      )}

      {decision.effect && (
        <div className="section" style={{ alignItems: 'stretch' }}>
          <span className="section-title">Множитель активного времени</span>
          <div className="effect-levels">
            {(['cautious', 'base', 'bold'] as const).map((level) => (
              <div key={level} className="stat" title={decision.effect![level].assumption}>
                <span className="label">{LEVEL_LABEL[level]}</span>
                <strong>{factorText(decision.effect![level].processing_factor)}</strong>
                <em>{speedupText(decision.effect![level].processing_factor)}</em>
              </div>
            ))}
          </div>
        </div>
      )}

      {decision.waiting && (
        <div className="waiting-measure section" style={{ alignItems: 'stretch' }} data-testid="waiting-measure">
          <span className="section-title">Как сократить ожидание: {decision.waiting.measure}</span>
          <ul className="detail-list">{decision.waiting.actions.map((t, i) => <li key={i}>{t}</li>)}</ul>
          <div className="effect-levels">
            {(['cautious', 'base', 'bold'] as const).map((level) => (
              <div key={level} className="stat" title={decision.waiting!.effect[level].assumption}>
                <span className="label">{LEVEL_LABEL[level]}</span>
                <strong>{factorText(decision.waiting!.effect[level].waiting_factor)}</strong>
                <em>ожидания</em>
              </div>
            ))}
          </div>
          {waitingAdded ? (
            <p className="muted" role="status" tabIndex={-1} ref={statusRef} data-testid="waiting-measure-added">
              Мера добавлена в To-Be на базовом уровне. Убрать её можно в редакторе этапа во вкладке To-Be (поле «Ожидание») или сбросом этапа — он уберёт и остальные изменения этапа.
            </p>
          ) : (
            <button
              type="button"
              className="btn btn-secondary"
              onClick={onAddWaitingMeasure}
              data-testid="add-waiting-measure"
              title="Добавить в To-Be множитель ожидания на базовом уровне с текстом допущения. Это организационная гипотеза, не автоматизация."
            >
              Добавить в To-Be (базово)
            </button>
          )}
        </div>
      )}

      {decision.human_support && decision.human_support.length > 0 && (
        <details className="detail-block disclosure" data-testid="human-support">
          <summary>Что подготовить человеку</summary>
          <div className="detail-block-body">
            <ul className="detail-list">{decision.human_support.map((t, i) => <li key={i}>{t}</li>)}</ul>
            <p className="muted">Решение остаётся за человеком; время этапа в расчёте не сокращается.</p>
          </div>
        </details>
      )}

      <Block title="Признаки и пороги">
        <table className="signal-table">
          <thead>
            <tr><th scope="col">Признак</th><th scope="col">Значение</th><th scope="col">Порог</th></tr>
          </thead>
          <tbody>
            {decision.signals.map((signal) => <SignalRow key={signal.id} signal={signal} />)}
          </tbody>
        </table>
      </Block>

      {hasMore && (
        <Block title="Альтернативы, риски и допущения">
          <SubList
            title="Отвергнутые альтернативы"
            items={decision.rejected.map((r) => <><strong>{TECH_LABEL[r.technology]}</strong> – {r.reason}</>)}
          />
          <SubList title="Риски" items={decision.risks} />
          <SubList title="Ограничения" items={decision.constraints} />
          <SubList title="Допущения" items={decision.assumptions} />
        </Block>
      )}
    </div>
  );
}

function SignalRow({ signal }: { signal: Signal }) {
  const met = signal.threshold !== undefined && signal.triggered;
  return (
    <tr>
      <th scope="row">{signal.label}</th>
      <td className={met ? 'signal-state is-met' : undefined}>{formatSignalValue(signal)}</td>
      <td className="muted">{signal.threshold !== undefined ? formatThreshold(signal) : '—'}</td>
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
