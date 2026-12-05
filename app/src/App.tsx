import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  Analysis,
  AssumptionLevel,
  GoalPlan,
  Issue,
  ProcessSnapshot,
  Scenario,
  StepOverride,
} from './core/model';
import {
  analyze,
  applyScenario,
  compareKpi,
  emptyScenario,
  exportScenario,
  hasErrors,
  isContextOverridden,
  parseScenario,
  resolveContext,
  validateProcess,
  validateScenario,
  withOverride,
  withWaitingMeasure,
  hasOtherWaiting,
  carryWaiting,
} from './core';
import { AppHeader } from './components/AppHeader';
import { Tabs, type TabId } from './components/Tabs';
import { EmptyState } from './components/EmptyState';
import { AsIsView } from './components/AsIsView';
import { AnalysisView } from './components/AnalysisView';
import { ToBeView } from './components/ToBeView';
import { GoalView } from './components/GoalView';
import { IssueList } from './components/IssueList';
import { Icon } from './components/Icon';
import { SAMPLES, type Sample } from './samples';
import { LEVEL_LABEL, type GoalKind } from './lib/labels';
import { errorsOf, issueCounts, warningsOf } from './lib/issues';
import { plural } from './lib/format';
import { scenarioIsEmpty } from './lib/scenarioDraft';

type Notice = { kind: 'ok' | 'error' | 'info'; text: string };
type LoadOutcome = 'loaded' | 'same' | 'invalid' | 'cancelled';

interface CommitOptions {
  silent?: boolean;
  bumpRevision?: boolean;
  clearDrafts?: boolean;
  successText?: string;
}

export default function App() {
  const [process, setProcess] = useState<ProcessSnapshot | null>(null);
  const [importIssues, setImportIssues] = useState<Issue[]>([]);
  const [sourceName, setSourceName] = useState('');
  const [tab, setTab] = useState<TabId>('as-is');
  const [selectedStepId, setSelectedStepId] = useState<string | null>(null);
  const [scenario, setScenario] = useState<Scenario | null>(null);
  const [, setStepIssues] = useState<Issue[]>([]);
  const [, setContextIssues] = useState<Issue[]>([]);
  const [externalIssues, setExternalIssues] = useState<Issue[]>([]);
  const [scenarioRevision, setScenarioRevision] = useState(0);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [examplesOpen, setExamplesOpen] = useState(false);
  const [kpiFocusRequest, setKpiFocusRequest] = useState(0);

  const [goalKind, setGoalKind] = useState<GoalKind>('cycle_reduction_pct');
  const [goalValue, setGoalValue] = useState('20');
  const [goalLevel, setGoalLevel] = useState<AssumptionLevel>('base');

  const processFileRef = useRef<HTMLInputElement | null>(null);
  // Tokens make async imports safe: a newer load intent or explicit scenario action
  // invalidates any file read that started earlier.
  const loadIntentRef = useRef(0);
  const processEpochRef = useRef(0);
  const scenarioActionRef = useRef(0);
  const scenarioImportIntentRef = useRef(0);
  const processRef = useRef<ProcessSnapshot | null>(null);
  const scenarioRef = useRef<Scenario | null>(null);
  // Each editor clears only its own draft indicator on commit, reset or unmount.
  const draftSourcesRef = useRef<Set<'context' | 'step'>>(new Set());
  const examplesOpenRef = useRef(false);
  const samplesButtonRef = useRef<HTMLButtonElement | null>(null);
  processRef.current = process;
  scenarioRef.current = scenario;
  examplesOpenRef.current = examplesOpen;

  const analysis: Analysis | null = useMemo(() => (process ? analyze(process) : null), [process]);
  const comparison = useMemo(
    () => (process && scenario ? compareKpi(process, scenario) : null),
    [process, scenario],
  );
  const toBe = useMemo(
    () => (process && scenario ? applyScenario(process, scenario) : null),
    [process, scenario],
  );
  const context = useMemo(
    () => (process && scenario ? resolveContext(process, scenario) : null),
    [process, scenario],
  );
  const contextOverridden = process && context ? isContextOverridden(process, context) : false;
  // Field errors are shown next to their fields; the banner is only for imported or applied scenarios.
  const scenarioIssues = externalIssues;

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 6500);
    return () => window.clearTimeout(timer);
  }, [notice]);

  useEffect(() => {
    if (!examplesOpen) return;
    // The workbench is only hidden, never unmounted, so its draft survives.
    // Focus cannot stay inside a hidden region: move it to the examples heading.
    document.getElementById('empty-heading')?.focus();
  }, [examplesOpen]);

  useEffect(() => {
    if (kpiFocusRequest === 0 || tab !== 'to-be') return;
    const element = document.getElementById('tobe-compare');
    if (!element) return;
    element.focus({ preventScroll: true });
    element.scrollIntoView({ block: 'start' });
    // Consume the request: a later ordinary return to To-Be must not refocus.
    setKpiFocusRequest(0);
  }, [kpiFocusRequest, tab]);

  const resetWorkbench = useCallback(() => {
    processEpochRef.current += 1;
    scenarioActionRef.current += 1;
    scenarioImportIntentRef.current += 1;
    processRef.current = null;
    setProcess(null);
    setScenario(null);
    setSelectedStepId(null);
    setImportIssues([]);
    setStepIssues([]);
    setContextIssues([]);
    setExternalIssues([]);
    setScenarioRevision((v) => v + 1);
    setTab('as-is');
    setNotice(null);
    setExamplesOpen(false);
    setKpiFocusRequest(0);
    draftSourcesRef.current.clear();
    setGoalKind('cycle_reduction_pct');
    setGoalValue('20');
    setGoalLevel('base');
  }, []);

  const beginProcessIntent = useCallback(() => {
    // A new process intent immediately invalidates an in-flight scenario import
    // and any older process file read, even before the new file resolves.
    loadIntentRef.current += 1;
    processEpochRef.current += 1;
    scenarioActionRef.current += 1;
    scenarioImportIntentRef.current += 1;
    return loadIntentRef.current;
  }, []);

  const loadText = useCallback(
    (text: string, source: string): LoadOutcome => {
      const result = validateProcess(text);
      if (!result.ok) {
        // Validate before clearing, so a broken file keeps the active process,
        // tab, selected step, scenario, KPI and in-progress edits.
        setSourceName(source);
        setImportIssues(result.errors);
        setNotice({
          kind: 'error',
          text: processRef.current
            ? 'Новый процесс не загружен. Текущий процесс и сценарий сохранены.'
            : 'Файл процесса не загружен.',
        });
        return 'invalid';
      }
      const current = processRef.current;
      // Compare the whole validated snapshot, not just process_id: key order must
      // not matter, and the same process must not throw away the workbench state.
      if (current && canonicalJson(current) === canonicalJson(result.value)) {
        setImportIssues([]);
        setExamplesOpen(false);
        setNotice({ kind: 'info', text: 'Этот процесс уже открыт. Изменения сохранены.' });
        return 'same';
      }
      if (current) {
        // Read the latest state at completion: a scenario may have been applied
        // while the file was being read.
        const hasWork = Boolean(
          (scenarioRef.current && !scenarioIsEmpty(scenarioRef.current)) || draftSourcesRef.current.size > 0,
        );
        if (
          hasWork &&
          !window.confirm(
            'Открыть другой процесс? Сохранённые изменения To-Be, условия сравнения и незавершённый черновик будут потеряны.',
          )
        ) {
          setNotice({ kind: 'info', text: 'Текущий процесс сохранён.' });
          return 'cancelled';
        }
      }
      resetWorkbench();
      setSourceName(source);
      processRef.current = result.value;
      setProcess(result.value);
      setScenario(emptyScenario(result.value));
      setSelectedStepId(result.value.steps[0]?.step_id ?? null);
      setImportIssues(result.warnings);
      setNotice({
        kind: 'ok',
        text: `Загружен «${result.value.name}»`,
      });
      return 'loaded';
    },
    [resetWorkbench],
  );

  const loadProcessFile = useCallback(
    async (file: File) => {
      const loadToken = beginProcessIntent();
      try {
        const text = await file.text();
        if (loadToken !== loadIntentRef.current) return;
        loadText(text, file.name);
      } catch {
        if (loadToken !== loadIntentRef.current) return;
        setSourceName(file.name);
        setImportIssues([
          {
            severity: 'error',
            code: 'file.read',
            message: 'Не удалось прочитать файл. Выберите текстовый JSON-файл процесса.',
            path: '',
          },
        ]);
        setNotice({
          kind: 'error',
          text: processRef.current
            ? 'Не удалось прочитать файл. Текущий процесс и сценарий сохранены.'
            : 'Не удалось прочитать файл. Выберите текстовый JSON-файл процесса.',
        });
      }
    },
    [beginProcessIntent, loadText],
  );

  const loadSample = useCallback(
    (sample: Sample) => {
      beginProcessIntent();
      // The validated-snapshot outcome alone decides whether the card is the
      // active one; the file name or a previous import error must not matter.
      const outcome = loadText(sample.text, `Пример ${sample.id}`);
      if (outcome === 'same') {
        window.requestAnimationFrame(() => samplesButtonRef.current?.focus());
      }
    },
    [beginProcessIntent, loadText],
  );

  const commitScenario = useCallback(
    (next: Scenario, options: CommitOptions = {}) => {
      if (!process) return false;
      const issues = validateScenario(process, next);
      if (hasErrors(issues)) {
        setExternalIssues(issues);
        if (!options.silent) {
          setNotice({ kind: 'error', text: 'Сценарий не прошёл проверку. Показан последний валидный сценарий.' });
        }
        // Stay on the tab that started the action; its alert shows the issue.
        return false;
      }
      scenarioActionRef.current += 1;
      setScenario(next);
      if (options.clearDrafts) {
        setStepIssues([]);
        setContextIssues([]);
        setExternalIssues(issues.filter((i) => i.severity === 'warning'));
      } else {
        setExternalIssues([]);
      }
      if (options.bumpRevision) setScenarioRevision((v) => v + 1);
      if (!options.silent) {
        setNotice({ kind: 'ok', text: options.successText ?? 'Сохранено, показатели пересчитаны.' });
      }
      return true;
    },
    [process],
  );

  const handleStepIssues = useCallback((issues: Issue[]) => {
    setStepIssues(issues);
  }, []);
  const handleContextIssues = useCallback((issues: Issue[]) => {
    setContextIssues(issues);
  }, []);

  const handleDraftChange = useCallback((source: 'context' | 'step', dirty: boolean) => {
    if (dirty) draftSourcesRef.current.add(source);
    else draftSourcesRef.current.delete(source);
  }, []);
  const handleStepDraftChange = useCallback((dirty: boolean) => handleDraftChange('step', dirty), [handleDraftChange]);
  const handleContextDraftChange = useCallback((dirty: boolean) => handleDraftChange('context', dirty), [handleDraftChange]);

  const handleStepCommit = useCallback(
    (next: Scenario, issues: Issue[], silent?: boolean) => {
      setStepIssues(issues);
      commitScenario(next, { silent, bumpRevision: false });
    },
    [commitScenario],
  );

  const handleContextCommit = useCallback(
    (next: Scenario, issues: Issue[], silent?: boolean) => {
      setContextIssues(issues);
      commitScenario(next, { silent, bumpRevision: false });
    },
    [commitScenario],
  );

  const handleResetStep = useCallback(() => {
    if (!process || !scenario || !selectedStepId) return;
    const next = withOverride(scenario, null, selectedStepId);
    if (commitScenario(next, { silent: false, bumpRevision: true, successText: 'Этап сброшен.' })) {
      setStepIssues([]);
    }
  }, [process, scenario, selectedStepId, commitScenario]);

  const handleResetScenario = useCallback(() => {
    if (!process || !scenario) return;
    if (!scenarioIsEmpty(scenario) && !window.confirm('Сбросить все изменения To-Be и условия сравнения?')) {
      return;
    }
    const next = emptyScenario(process);
    if (
      commitScenario(next, {
        silent: false,
        bumpRevision: true,
        clearDrafts: true,
        successText: 'Сценарий сброшен.',
      })
    ) {
      setStepIssues([]);
      setContextIssues([]);
      setExternalIssues([]);
    }
  }, [process, scenario, commitScenario]);

  const handleResetContext = useCallback(() => {
    if (!process || !scenario) return;
    const next: Scenario = { ...scenario };
    delete next.comparison_context;
    if (
      commitScenario(next, {
        silent: false,
        bumpRevision: true,
        successText: 'Условия возвращены к исходным.',
      })
    ) {
      setContextIssues([]);
    }
  }, [process, scenario, commitScenario]);

  const applyExternalScenario = useCallback(
    (next: Scenario, successText: string) => {
      const ok = commitScenario(next, {
        silent: false,
        bumpRevision: true,
        clearDrafts: true,
        successText,
      });
      if (ok) {
        setTab('to-be');
        setKpiFocusRequest((v) => v + 1);
      }
      return ok;
    },
    [commitScenario],
  );

  const handleApplyRecommendations = useCallback(() => {
    if (!analysis || !process) return;
    if (analysis.verdict === 'improve') {
      // Рекомендации ожидание не меняют: введённые человеком меры по ожиданию сохраняются.
      const base: Scenario = scenario
        ? { ...analysis.recommended, step_overrides: carryWaiting(analysis.recommended.step_overrides, scenario.step_overrides) }
        : analysis.recommended;
      const recommended: Scenario = scenario?.comparison_context
        ? { ...base, comparison_context: scenario.comparison_context }
        : base;
      const replacesEdits = Boolean(
        scenario &&
          scenario.step_overrides.length > 0 &&
          overridesWouldBeReplaced(scenario.step_overrides, recommended.step_overrides),
      );
      if (
        replacesEdits &&
        !window.confirm('Применение рекомендаций заменит сохранённые изменения этапов. Продолжить?')
      ) {
        return;
      }
      applyExternalScenario(recommended, 'Рекомендации применены в To-Be. Эффект — гипотеза, не измеренный результат.');
    } else {
      applyExternalScenario(emptyScenario(process), 'Процесс оставлен как есть.');
    }
  }, [analysis, process, scenario, applyExternalScenario]);

  const handleAddWaitingMeasure = useCallback(
    (stepId: string) => {
      if (!analysis || !scenario) return;
      const decision = analysis.decisions.find((d) => d.step_id === stepId);
      if (!decision?.waiting) return;
      const current = scenario.step_overrides.find((o) => o.step_id === stepId);
      if (
        hasOtherWaiting(current, decision) &&
        !window.confirm('У этапа уже есть своё допущение об ожидании. Заменить его предложенной мерой?')
      ) {
        return;
      }
      const next = withOverride(scenario, withWaitingMeasure(current, decision, 'base'), stepId);
      commitScenario(next, {
        silent: false,
        bumpRevision: true,
        successText: 'Мера по ожиданию добавлена в To-Be. Это организационная гипотеза, не измеренный результат.',
      });
    },
    [analysis, scenario, commitScenario],
  );

  const handleKeepAsIs = useCallback(() => {
    if (!process || !scenario) return;
    // "Keep as is" clears step overrides but keeps the comparison conditions.
    const next: Scenario = scenario.comparison_context
      ? { ...emptyScenario(process), comparison_context: scenario.comparison_context }
      : emptyScenario(process);
    if (
      scenario.step_overrides.length > 0 &&
      !window.confirm('Убрать сохранённые изменения этапов? Процесс останется как есть.')
    ) {
      return;
    }
    applyExternalScenario(next, 'Процесс оставлен как есть.');
  }, [process, scenario, applyExternalScenario]);

  const handleApplyPlan = useCallback(
    (plan: GoalPlan) => {
      if (!plan.scenario) return;
      const level = plan.level;
      applyExternalScenario(
        plan.scenario,
        `План «${LEVEL_LABEL[level]}» применён в To-Be. Эффект — гипотеза, не измеренный результат.`,
      );
    },
    [applyExternalScenario],
  );

  const handleImportScenario = useCallback(
    async (file: File) => {
      if (!process) return;
      const processAtStart = process;
      const processToken = processEpochRef.current;
      const actionToken = scenarioActionRef.current;
      const importToken = scenarioImportIntentRef.current + 1;
      scenarioImportIntentRef.current = importToken;
      const stale = () =>
        importToken !== scenarioImportIntentRef.current ||
        processToken !== processEpochRef.current ||
        processRef.current !== processAtStart ||
        actionToken !== scenarioActionRef.current;

      let text = '';
      try {
        text = await file.text();
      } catch {
        if (stale()) return;
        setExternalIssues([
          { severity: 'error', code: 'file.read', message: 'Не удалось прочитать файл сценария.', path: '' },
        ]);
        setNotice({ kind: 'error', text: 'Не удалось прочитать файл сценария.' });
        return;
      }
      if (stale()) return;

      const parsed = parseScenario(text);
      if (!parsed.ok) {
        setExternalIssues(parsed.errors);
        setStepIssues([]);
        setContextIssues([]);
        setNotice({ kind: 'error', text: 'Сценарий отклонён: файл не соответствует схеме. Показан последний валидный сценарий.' });
        return;
      }
      const logical = validateScenario(processAtStart, parsed.value);
      const issues = [...parsed.warnings, ...logical];
      if (stale()) return;
      if (hasErrors(issues)) {
        setExternalIssues(issues);
        setStepIssues([]);
        setContextIssues([]);
        setNotice({ kind: 'error', text: 'Сценарий отклонён проверкой. Показан последний валидный сценарий.' });
        return;
      }
      scenarioActionRef.current += 1;
      setScenario(parsed.value);
      setExternalIssues(issues);
      setStepIssues([]);
      setContextIssues([]);
      setScenarioRevision((v) => v + 1);
      // Apply the valid scenario, but keep the current selection when the
      // examples list is open; switching tabs there would hide the list.
      if (!examplesOpenRef.current) setTab('to-be');
      setNotice({ kind: 'ok', text: `Сценарий «${parsed.value.name}» проверен и применён.` });
    },
    [process],
  );

  const handleExportScenario = useCallback(() => {
    if (!process || !scenario) return;
    const text = exportScenario(scenario);
    const blob = new Blob([text], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `${process.process_id}_to_be.json`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
    setNotice({ kind: 'ok', text: 'Сценарий сохранён в JSON.' });
  }, [process, scenario]);

  const openProcessPicker = useCallback(() => processFileRef.current?.click(), []);
  const handleSelect = useCallback((stepId: string) => setSelectedStepId(stepId), []);
  const openExamples = useCallback(() => {
    setExamplesOpen(true);
    // The previous "loaded" toast belongs to the hidden workbench.
    setNotice(null);
  }, []);
  const continueProcess = useCallback(() => {
    setExamplesOpen(false);
    // Return focus to the control that opened the examples overlay.
    window.requestAnimationFrame(() => samplesButtonRef.current?.focus());
  }, []);
  const handleTabChange = useCallback((next: TabId) => {
    setExamplesOpen(false);
    setTab(next);
  }, []);

  return (
    <div className="app" data-testid="app-shell">
      <AppHeader
        process={process}
        onImport={openProcessPicker}
        onShowSamples={openExamples}
        samplesOpen={examplesOpen}
        samplesButtonRef={samplesButtonRef}
      >
        {process && analysis && !examplesOpen && (
          <Tabs active={tab} onChange={handleTabChange} />
        )}
      </AppHeader>

      <main className="app-main container">
        {process && !examplesOpen && importIssues.some((issue) => issue.severity === 'error') && (
          <details className="scenario-alert has-errors" open data-testid="process-import-error">
            <summary>
              <Icon name="alert" size={15} />
              <span>
                Новый процесс не загружен{sourceName ? ` · ${sourceName}` : ''}. Показан текущий процесс и сценарий.
              </span>
            </summary>
            <IssueList issues={importIssues} dense showWhere testId="process-import-errors" />
          </details>
        )}

        {process && scenario && analysis && scenarioIssues.length > 0 && (
          <ScenarioAlert issues={scenarioIssues} />
        )}

        {(!process || examplesOpen) && (
          <EmptyState
            samples={SAMPLES}
            importIssues={importIssues}
            sourceName={sourceName}
            processName={process?.name}
            onPickFile={openProcessPicker}
            onFile={(file) => void loadProcessFile(file)}
            onLoadSample={loadSample}
            onContinue={process ? continueProcess : undefined}
          />
        )}

        <div className="workbench-views" hidden={examplesOpen}>
        {process && analysis && tab === 'as-is' && (
          <AsIsView
            process={process}
            analysis={analysis}
            selectedStepId={selectedStepId}
            onSelect={handleSelect}
            onOpenAnalysis={() => setTab('analysis')}
          />
        )}

        {process && analysis && tab === 'analysis' && (
          <AnalysisView
            process={process}
            analysis={analysis}
            selectedStepId={selectedStepId}
            onSelect={handleSelect}
            onApplyRecommendations={handleApplyRecommendations}
            onKeepAsIs={handleKeepAsIs}
            onOpenToBe={() => setTab('to-be')}
            scenario={scenario}
            onAddWaitingMeasure={handleAddWaitingMeasure}
          />
        )}

        {process && analysis && scenario && comparison && toBe && tab === 'to-be' && (
          <ToBeView
            process={process}
            analysis={analysis}
            scenario={scenario}
            comparison={comparison}
            toBe={toBe}
            selectedStepId={selectedStepId}
            resetToken={scenarioRevision}
            onSelect={handleSelect}
            onCommitScenario={handleStepCommit}
            onIssues={handleStepIssues}
            onStepDraftChange={handleStepDraftChange}
            onContextDraftChange={handleContextDraftChange}
            onResetScenario={handleResetScenario}
            onResetStep={handleResetStep}
            onResetContext={handleResetContext}
            onImportScenario={(file) => void handleImportScenario(file)}
            onExportScenario={handleExportScenario}
            onApplyRecommendations={handleApplyRecommendations}
          />
        )}

        {process && analysis && scenario && context && tab === 'goal' && (
          <GoalView
            process={process}
            analysis={analysis}
            context={context}
            contextOverridden={contextOverridden}
            goalKind={goalKind}
            goalValue={goalValue}
            goalLevel={goalLevel}
            onKindChange={setGoalKind}
            onValueChange={setGoalValue}
            onLevelChange={setGoalLevel}
            onApplyPlan={handleApplyPlan}
            onOpenToBe={() => setTab('to-be')}
          />
        )}
        </div>
      </main>

      <input
        ref={processFileRef}
        type="file"
        accept=".json,application/json"
        hidden
        data-testid="file-input"
        onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          if (file) void loadProcessFile(file);
          event.currentTarget.value = '';
        }}
      />

      {notice && (
        <div className={`toast toast-${notice.kind}`} role="status" aria-live="polite" data-testid="toast">
          <Icon name={notice.kind === 'ok' ? 'check' : notice.kind === 'error' ? 'alert' : 'info'} size={15} />
          <span>{notice.text}</span>
          <button type="button" className="toast-close" onClick={() => setNotice(null)} aria-label="Закрыть уведомление">×</button>
        </div>
      )}
    </div>
  );
}

/** Stable JSON: object key order does not change the string, array order does. */
function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (value && typeof value === 'object') {
    const entries = Object.keys(value as Record<string, unknown>)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${canonicalJson((value as Record<string, unknown>)[key])}`);
    return `{${entries.join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}

const OVERRIDE_COMPARE_KEYS: readonly (keyof StepOverride)[] = [
  'step_id', 'technology', 'rationale',
  'processing_min', 'processing_factor', 'waiting_min', 'waiting_factor',
  'processing_assumption', 'waiting_assumption', 'human_control',
];

function overrideSignature(override: StepOverride): string {
  return JSON.stringify(OVERRIDE_COMPARE_KEYS.map((key) => [key, override[key] ?? null]));
}

/** True when at least one saved step edit differs from what the new scenario would store. */
function overridesWouldBeReplaced(existing: readonly StepOverride[], next: readonly StepOverride[]): boolean {
  const byStep = new Map(next.map((override) => [override.step_id, overrideSignature(override)]));
  return existing.some(
    (override) => !waitingOnly(override) && byStep.get(override.step_id) !== overrideSignature(override),
  );
}

/** A manual step with only a waiting assumption: recommendations keep the waiting part, nothing is lost. */
function waitingOnly(o: StepOverride): boolean {
  return (
    (o.technology === 'manual' || o.technology === 'none') &&
    o.processing_min === undefined &&
    o.processing_factor === undefined &&
    o.human_control === undefined &&
    (o.waiting_min !== undefined || o.waiting_factor !== undefined)
  );
}

function ScenarioAlert({ issues }: { issues: readonly Issue[] }) {
  const counts = issueCounts(issues);
  const errors = errorsOf(issues);
  const warnings = warningsOf(issues);
  const summary = [
    counts.errors > 0 ? `${counts.errors} ${plural(counts.errors, 'ошибка', 'ошибки', 'ошибок')}` : null,
    counts.warnings > 0 ? `${counts.warnings} ${plural(counts.warnings, 'предупреждение', 'предупреждения', 'предупреждений')}` : null,
  ].filter(Boolean).join(', ');
  return (
    <details className={`scenario-alert disclosure${counts.errors > 0 ? ' has-errors' : ''}`} open={counts.errors > 0} data-testid="scenario-alert">
      <summary>
        <Icon name={counts.errors > 0 ? 'alert' : 'info'} size={15} />
        <span>
          {counts.errors > 0
            ? `Изменение не применено: ${summary}. Расчёт — по последнему валидному сценарию.`
            : `Сценарий применён, ${summary}.`}
        </span>
      </summary>
      {errors.length > 0 && <IssueList issues={errors} dense showWhere testId="scenario-errors-list" />}
      {warnings.length > 0 && <IssueList issues={warnings} dense showWhere testId="scenario-warnings-list" />}
    </details>
  );
}
