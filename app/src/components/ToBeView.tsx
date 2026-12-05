import { useRef } from 'react';
import type { Analysis, Comparison, Issue, ProcessSnapshot, Scenario, ToBe, ToBeStep } from '../core/model';
import { computeKpi, formatMinutes, formatRub, reductionPercent } from '../core';
import { scenarioIsEmpty } from '../lib/scenarioDraft';
import { signedMinutes, signedPercent, signedRub } from '../lib/format';
import { ContextEditor } from './ContextEditor';
import { CompareTable } from './CompareTable';
import { CanvasPanel } from './CanvasPanel';
import { WaitBar } from './WaitBar';
import { ScenarioEditor } from './ScenarioEditor';
import { StepNav } from './Inspector';
import { Icon } from './Icon';

interface ToBeViewProps {
  process: ProcessSnapshot;
  analysis: Analysis;
  scenario: Scenario;
  comparison: Comparison;
  toBe: ToBe;
  selectedStepId: string | null;
  resetToken: number;
  onSelect: (stepId: string) => void;
  onCommitScenario: (next: Scenario, issues: Issue[], silent?: boolean) => void;
  onIssues: (issues: Issue[]) => void;
  onResetScenario: () => void;
  onResetStep: () => void;
  onResetContext: () => void;
  onImportScenario: (file: File) => void;
  onExportScenario: () => void;
  onApplyRecommendations: () => void;
}

export function ToBeView({
  process,
  analysis,
  scenario,
  comparison,
  toBe,
  selectedStepId,
  resetToken,
  onSelect,
  onCommitScenario,
  onIssues,
  onResetScenario,
  onResetStep,
  onResetContext,
  onImportScenario,
  onExportScenario,
  onApplyRecommendations,
}: ToBeViewProps) {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const step = toBe.steps.find((s) => s.step_id === selectedStepId) ?? null;
  const metrics = computeKpi(toBe.steps, comparison.context);
  const empty = scenarioIsEmpty(scenario);
  const bottleneckIds = new Set(analysis.findings.filter((f) => f.kind === 'waiting_bottleneck').map((f) => f.step_id));
  const hasRecommendation = analysis.verdict === 'improve';

  return (
    <div className="view" id="panel-to-be" role="tabpanel" aria-labelledby="tab-to-be">
      <div className="view-head">
        <div>
          <div className="eyebrow">Сценарий изменений</div>
          <h1 className="view-title">To-Be</h1>
          <p className="view-sub">
            Та же структура, этапы и связи. Меняются только разрешённые параметры и технологии;
            каждая правка проходит <code>validateScenario</code> до пересчёта.
          </p>
          <div className="results-brief" data-testid="results-brief" aria-label="Краткий эффект To-Be">
            <span className="result-item" data-testid="results-cycle">
              <span className="result-label">Цикл</span>
              <span className="result-from">{formatMinutes(comparison.as_is.cycle_minutes)}</span>
              <span className="result-arrow" aria-hidden="true">→</span>
              <span className="result-to">{formatMinutes(comparison.to_be.cycle_minutes)}</span>
              <span className="result-delta is-positive">{signedMinutes(comparison.delta.cycle_saved_per_case_min)}</span>
              {comparison.delta.cycle_reduction_percent !== null && (
                <span className="result-pct">{signedPercent(comparison.delta.cycle_reduction_percent)}</span>
              )}
            </span>
            <span className="result-divider" aria-hidden="true" />
            <span className="result-item" data-testid="results-cost">
              <span className="result-label">Стоимость</span>
              <span className="result-from">{formatRub(comparison.as_is.monthly_labor_cost_rub)}</span>
              <span className="result-arrow" aria-hidden="true">→</span>
              <span className="result-to">{formatRub(comparison.to_be.monthly_labor_cost_rub)}</span>
              <span className="result-delta is-positive">{signedRub(comparison.delta.gross_labor_saving_rub_per_month)}</span>
              {reductionPercent(comparison.as_is.monthly_labor_cost_rub, comparison.to_be.monthly_labor_cost_rub) !== null && (
                <span className="result-pct">{signedPercent(reductionPercent(comparison.as_is.monthly_labor_cost_rub, comparison.to_be.monthly_labor_cost_rub)!)}</span>
              )}
            </span>
            <a className="result-link" href="#tobe-compare" data-testid="jump-to-compare">К таблице ↓</a>
          </div>
        </div>
        <div className="view-actions">
          <input
            ref={fileRef}
            type="file"
            accept=".json,application/json"
            hidden
            data-testid="scenario-file-input"
            onChange={(event) => {
              const file = event.currentTarget.files?.[0];
              if (file) onImportScenario(file);
              event.currentTarget.value = '';
            }}
          />
          <button type="button" className="btn btn-secondary" onClick={() => fileRef.current?.click()} data-testid="import-scenario">
            <Icon name="upload" size={15} />
            Импорт сценария
          </button>
          <button type="button" className="btn btn-secondary" onClick={onExportScenario} data-testid="export-scenario">
            <Icon name="download" size={15} />
            Экспорт
          </button>
          <button type="button" className="btn btn-ghost" onClick={onResetScenario} disabled={empty} data-testid="reset-scenario">
            <Icon name="reset" size={15} />
            Сброс
          </button>
        </div>
      </div>

      {empty && (
        <div className="scenario-empty panel" data-testid="scenario-empty">
          <div>
            <strong>Сценарий пуст — To-Be совпадает с As-Is.</strong>
            <span>Измените этап в инспекторе, импортируйте сценарий или примените рекомендации анализа.</span>
          </div>
          {hasRecommendation && (
            <button type="button" className="btn btn-primary" onClick={onApplyRecommendations} data-testid="apply-recommendations-empty">
              Применить рекомендации (базово)
            </button>
          )}
        </div>
      )}

      <ContextEditor
        process={process}
        scenario={scenario}
        resetToken={resetToken}
        onCommit={onCommitScenario}
        onIssues={onIssues}
        onReset={onResetContext}
      />

      <div className="workspace">
        <div className="workspace-main">
          <CanvasPanel
            process={process}
            mode="to-be"
            toBe={toBe}
            analysis={analysis}
            selectedStepId={selectedStepId}
            onSelect={onSelect}
          />
          <WaitBar
            steps={toBe.steps}
            metrics={metrics}
            selectedStepId={selectedStepId}
            bottleneckIds={bottleneckIds}
            onSelect={onSelect}
          />
          <CompareTable process={process} comparison={comparison} scenario={scenario} />
        </div>

        <aside className="inspector panel" aria-label="Редактор этапа To-Be" data-testid="inspector">
          <div className="inspector-head">
            <div>
              <div className="eyebrow">Инспектор To-Be</div>
              <div className="inspector-sub" title={scenario.name}>{scenario.name}</div>
            </div>
            <StepNav steps={toBe.steps} selectedStepId={selectedStepId} onSelect={onSelect} />
          </div>
          {step ? (
            <div className="inspector-body">
              <ScenarioEditor
                process={process}
                scenario={scenario}
                step={step as ToBeStep}
                decision={analysis.decisions.find((d) => d.step_id === step.step_id) ?? analysis.decisions[0]}
                resetToken={resetToken}
                onCommit={onCommitScenario}
                onIssues={onIssues}
                onResetStep={onResetStep}
              />
            </div>
          ) : (
            <div className="inspector-body empty-inspector">
              <Icon name="info" size={18} />
              <p>Выберите этап на графе, чтобы изменить технологию или время.</p>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
