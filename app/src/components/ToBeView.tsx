import { useMemo, useRef, type Ref } from 'react';
import type { Analysis, Comparison, Issue, ProcessSnapshot, Scenario, ToBe, ToBeStep } from '../core/model';
import { scenarioIsEmpty } from '../lib/scenarioDraft';
import { ContextEditor } from './ContextEditor';
import { CompareTable } from './CompareTable';
import { CanvasPanel } from './CanvasPanel';
import { ScenarioEditor } from './ScenarioEditor';
import { InspectorShell } from './Inspector';
import { Icon } from './Icon';
import { useTallestVariant } from '../lib/useTallestVariant';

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
  onStepDraftChange: (dirty: boolean) => void;
  onContextDraftChange: (dirty: boolean) => void;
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
  onStepDraftChange,
  onContextDraftChange,
  onResetScenario,
  onResetStep,
  onResetContext,
  onImportScenario,
  onExportScenario,
  onApplyRecommendations,
}: ToBeViewProps) {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const empty = scenarioIsEmpty(scenario);
  const hasRecommendation = analysis.verdict === 'improve';

  return (
    <div className="view" id="panel-to-be" role="tabpanel" aria-labelledby="tab-to-be">
      <h1 className="sr-only">To-Be</h1>
      <div className="toolbar">
        <ContextEditor
          process={process}
          scenario={scenario}
          resetToken={resetToken}
          onCommit={onCommitScenario}
          onIssues={onIssues}
          onDraftChange={onContextDraftChange}
          onReset={onResetContext}
        />
        <div className="toolbar-actions">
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
          <button type="button" className="btn btn-ghost" onClick={() => fileRef.current?.click()} data-testid="import-scenario" title="Загрузить сценарий To-Be из JSON">
            Импорт
          </button>
          <button type="button" className="btn btn-ghost" onClick={onExportScenario} data-testid="export-scenario" title="Сохранить сценарий в JSON">
            Экспорт
          </button>
          <button type="button" className="btn btn-ghost" onClick={onResetScenario} disabled={empty} data-testid="reset-scenario" title="Убрать все изменения сценария">
            Сбросить
          </button>
        </div>
      </div>

      {empty && (
        <div className="scenario-empty" data-testid="scenario-empty">
          <span>Изменений пока нет: To-Be совпадает с As-Is.</span>
          {hasRecommendation && (
            <button type="button" className="btn btn-primary" onClick={onApplyRecommendations} data-testid="apply-recommendations-empty">
              Применить рекомендации
            </button>
          )}
        </div>
      )}

      <CompareTable comparison={comparison} />

      <div className="workspace">
        <CanvasPanel
          process={process}
          mode="to-be"
          toBe={toBe}
          analysis={analysis}
          selectedStepId={selectedStepId}
          onSelect={onSelect}
        />

        <ToBeInspector
          process={process}
          analysis={analysis}
          scenario={scenario}
          toBe={toBe}
          selectedStepId={selectedStepId}
          resetToken={resetToken}
          onSelect={onSelect}
          onCommitScenario={onCommitScenario}
          onIssues={onIssues}
          onStepDraftChange={onStepDraftChange}
          onResetStep={onResetStep}
        />
      </div>
    </div>
  );
}

interface ToBePanelProps {
  process: ProcessSnapshot;
  analysis: Analysis;
  scenario: Scenario;
  toBe: ToBe;
  selectedStepId: string | null;
  resetToken: number;
  onSelect: (stepId: string) => void;
  onCommitScenario: (next: Scenario, issues: Issue[], silent?: boolean) => void;
  onIssues: (issues: Issue[]) => void;
  onStepDraftChange: (dirty: boolean) => void;
  onResetStep: () => void;
}

const noop = () => {};

/** The step editor sized to its tallest step, so switching steps never moves the graph. */
function ToBeInspector(props: ToBePanelProps) {
  const panelRef = useRef<HTMLElement | null>(null);
  const keys = useMemo(() => props.toBe.steps.map((s) => s.step_id), [props.toBe.steps]);
  const minHeight = useTallestVariant(
    panelRef,
    keys,
    (stepId) => (
      <ToBePanel
        key={stepId}
        {...props}
        selectedStepId={stepId}
        onSelect={noop}
        onCommitScenario={noop}
        onIssues={noop}
        onStepDraftChange={noop}
        onResetStep={noop}
      />
    ),
    [props.scenario, props.toBe, props.analysis],
  );
  return <ToBePanel {...props} panelRef={panelRef} minHeight={minHeight} />;
}

function ToBePanel({
  process,
  analysis,
  scenario,
  toBe,
  selectedStepId,
  resetToken,
  onSelect,
  onCommitScenario,
  onIssues,
  onStepDraftChange,
  onResetStep,
  panelRef,
  minHeight,
}: ToBePanelProps & { panelRef?: Ref<HTMLElement>; minHeight?: number }) {
  const step = toBe.steps.find((s) => s.step_id === selectedStepId) ?? null;
  return (
    <InspectorShell
      label="Редактор этапа To-Be"
      steps={toBe.steps}
      selectedStepId={selectedStepId}
      onSelect={onSelect}
      testId="inspector"
      panelRef={panelRef}
      minHeight={minHeight}
    >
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
            onDraftChange={onStepDraftChange}
            onResetStep={onResetStep}
          />
        </div>
      ) : (
        <div className="inspector-body empty-inspector">
          <Icon name="info" size={18} />
          <p>Выберите этап на схеме.</p>
        </div>
      )}
    </InspectorShell>
  );
}
