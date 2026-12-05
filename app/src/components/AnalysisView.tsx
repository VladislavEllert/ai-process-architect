import type { ReactNode } from 'react';
import type { Analysis, ProcessSnapshot, Signal, StepDecision } from '../core/model';
import { TECH_LABEL, THRESHOLDS } from '../core';
import { formatHours, formatMinutes, formatNumber, formatPercent } from '../core';
import { factorText, formatSignalValue, plural, safeMinutes } from '../lib/format';
import { LEVEL_LABEL } from '../lib/labels';
import { Icon } from './Icon';
import { InspectorShell, StepHeading } from './Inspector';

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
      <section className="page-head" data-testid="analysis-verdict" title={analysis.reasons.join('\n')}>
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

      <div className="analysis-grid">
        <div className="analysis-col">
        <section className="analysis-main panel" aria-label="Решения по этапам" data-testid="analysis-decisions">
          <ul className="decision-list">
            {process.steps.map((s, index) => {
              const d = analysis.decisions.find((x) => x.step_id === s.step_id);
              if (!d) return null;
              const selected = s.step_id === step?.step_id;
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
                    <span className="decision-index">{index + 1}</span>
                    <span className="decision-name">{s.name}</span>
                    <span className={change ? 'decision-tech' : 'decision-tech is-keep'}>
                      {change ? TECH_LABEL[d.technology] : 'Без изменений'}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>

          <details className="methodology disclosure" data-testid="methodology">
            <summary>Как работает анализ: правила и пороги</summary>
            <div className="methodology-body">
              <ol>
                <li>Для типа действия выбирается кандидат технологии; для экспертного решения при объёме от {formatNumber(THRESHOLDS.mlMinMonthlyVolume)} заявок и доле ошибок от {formatPercent(THRESHOLDS.mlMinErrorRate * 100)} рассматривается классическое ML.</li>
                <li>Политика имеет приоритет: <code>manual_only</code> остаётся ручной, роль «Сервис» считается уже автоматизированной, ответственные решения человека не автоматизируются.</li>
                <li>Рекомендация выдаётся, только если базовая экономия проходит все три порога существенности одновременно.</li>
                <li>Эффект — множитель активного времени по уровню допущения. Ожидание каталог не меняет никогда.</li>
                <li>Долгое ожидание и доля ошибок — отдельные находки, а не автоматическое сокращение времени.</li>
                <li>Пороги и множители — раскрытые гипотезы команды, не измеренный эффект. Рекомендованный сценарий проверяется и применяется только по кнопке.</li>
              </ol>
              <dl className="facts">
                <Threshold label="Экономия на заявку" value={formatMinutes(THRESHOLDS.minSavingMinPerCase)} />
                <Threshold label="Экономия в месяц" value={formatHours(THRESHOLDS.minSavingHoursMonth)} />
                <Threshold label="Доля от активного" value={formatPercent(THRESHOLDS.minSavingShareOfActive * 100)} />
                <Threshold label="Долгое ожидание" value={formatMinutes(THRESHOLDS.waitingMinAbs)} />
                <Threshold label="Доля ожидания в цикле" value={formatPercent(THRESHOLDS.waitingShareOfCycle * 100)} />
                <Threshold label="Признак ошибок" value={formatPercent(THRESHOLDS.errorRateNotice * 100)} />
                <Threshold label="ML: объём, заявок/мес" value={formatNumber(THRESHOLDS.mlMinMonthlyVolume)} />
                <Threshold label="ML: доля ошибок" value={formatPercent(THRESHOLDS.mlMinErrorRate * 100)} />
              </dl>
            </div>
          </details>
        </div>

        <InspectorShell
          label="Аргументы по этапу"
          steps={process.steps}
          selectedStepId={step?.step_id ?? null}
          onSelect={onSelect}
          testId="analysis-detail"
        >
          {step && decision ? (
            <div className="inspector-body">
              <StepHeading step={step} />
              <DecisionDetail decision={decision} />
            </div>
          ) : (
            <div className="inspector-body empty-inspector">
              <Icon name="info" size={18} />
              <p>Выберите этап в списке.</p>
            </div>
          )}
        </InspectorShell>
      </div>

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

function DecisionDetail({ decision }: { decision: StepDecision }) {
  const change = decision.verdict === 'change';
  const hasMore = decision.rejected.length + decision.risks.length + decision.constraints.length + decision.assumptions.length > 0;
  return (
    <div className="decision-detail" data-testid="decision-detail">
      <div className="section">
        <span className="label">{change ? 'Рекомендация' : 'Решение'}</span>
        <span className="decision-verdict">{change ? TECH_LABEL[decision.technology] : 'Оставить как есть'}</span>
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
              </div>
            ))}
          </div>
        </div>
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
            items={decision.rejected.map((r) => <><strong>{TECH_LABEL[r.technology]}</strong> — {r.reason}</>)}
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
