import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  Analysis,
  AssumptionLevel,
  GoalPlan,
  Issue,
  ProcessSnapshot,
  Scenario,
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
import type { GoalKind } from './lib/labels';
import { errorsOf, issueCounts, warningsOf } from './lib/issues';
import { plural } from './lib/format';

type Notice = { kind: 'ok' | 'error' | 'info'; text: string };

interface CommitOptions {
  silent?: boolean;
  bumpRevision?: boolean;
  clearDrafts?: boolean;
  successText?: string;
  focusIssuesOnError?: boolean;
}

export default function App() {
  const [process, setProcess] = useState<ProcessSnapshot | null>(null);
  const [importIssues, setImportIssues] = useState<Issue[]>([]);
  const [sourceName, setSourceName] = useState('');
  const [tab, setTab] = useState<TabId>('as-is');
  const [selectedStepId, setSelectedStepId] = useState<string | null>(null);
  const [scenario, setScenario] = useState<Scenario | null>(null);
  const [stepIssues, setStepIssues] = useState<Issue[]>([]);
  const [contextIssues, setContextIssues] = useState<Issue[]>([]);
  const [externalIssues, setExternalIssues] = useState<Issue[]>([]);
  const [scenarioRevision, setScenarioRevision] = useState(0);
  const [notice, setNotice] = useState<Notice | null>(null);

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
  processRef.current = process;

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
  const scenarioIssues = useMemo(
    () => [...stepIssues, ...contextIssues, ...externalIssues],
    [stepIssues, contextIssues, externalIssues],
  );

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 6500);
    return () => window.clearTimeout(timer);
  }, [notice]);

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
    setGoalKind('cycle_reduction_pct');
    setGoalValue('20');
    setGoalLevel('base');
  }, []);

  const loadText = useCallback(
    (text: string, source: string) => {
      loadIntentRef.current += 1;
      resetWorkbench();
      setSourceName(source);
      const result = validateProcess(text);
      if (!result.ok) {
        setImportIssues(result.errors);
        return false;
      }
      processRef.current = result.value;
      setProcess(result.value);
      setScenario(emptyScenario(result.value));
      setSelectedStepId(result.value.steps[0]?.step_id ?? null);
      setImportIssues(result.warnings);
      setNotice({
        kind: 'ok',
        text: `Загружен процесс «${result.value.name}»: ${result.value.steps.length} этапов. As-Is и анализ рассчитаны локально.`,
      });
      return true;
    },
    [resetWorkbench],
  );

  const loadProcessFile = useCallback(
    async (file: File) => {
      const loadToken = loadIntentRef.current + 1;
      loadIntentRef.current = loadToken;
      // A new process intent immediately invalidates an in-flight scenario import
      // and any older process file read, even before the new file resolves.
      processEpochRef.current += 1;
      scenarioActionRef.current += 1;
      scenarioImportIntentRef.current += 1;
      try {
        const text = await file.text();
        if (loadToken !== loadIntentRef.current) return;
        loadText(text, file.name);
      } catch {
        if (loadToken !== loadIntentRef.current) return;
        resetWorkbench();
        setSourceName(file.name);
        setImportIssues([
          {
            severity: 'error',
            code: 'file.read',
            message: 'Не удалось прочитать файл. Выберите текстовый JSON-файл процесса.',
            path: '',
          },
        ]);
      }
    },
    [loadText, resetWorkbench],
  );

  const loadSample = useCallback(
    (sample: Sample) => {
      loadText(sample.text, `Пример ${sample.id}`);
    },
    [loadText],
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
        if (options.focusIssuesOnError) setTab('to-be');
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
        setNotice({ kind: 'ok', text: options.successText ?? 'Сценарий проверен и применён. KPI пересчитаны.' });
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
    if (commitScenario(next, { silent: false, bumpRevision: true, successText: 'Изменение этапа сброшено.' })) {
      setStepIssues([]);
    }
  }, [process, scenario, selectedStepId, commitScenario]);

  const handleResetScenario = useCallback(() => {
    if (!process) return;
    const next = emptyScenario(process);
    if (
      commitScenario(next, {
        silent: false,
        bumpRevision: true,
        clearDrafts: true,
        successText: 'Сценарий сброшен: To-Be снова совпадает с As-Is. Исходный JSON не изменён.',
      })
    ) {
      setStepIssues([]);
      setContextIssues([]);
      setExternalIssues([]);
    }
  }, [process, commitScenario]);

  const handleResetContext = useCallback(() => {
    if (!process || !scenario) return;
    const next: Scenario = { ...scenario };
    delete next.comparison_context;
    if (
      commitScenario(next, {
        silent: false,
        bumpRevision: true,
        successText: 'Условия сравнения возвращены к исходным As-Is.',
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
        focusIssuesOnError: true,
      });
      if (ok) setTab('to-be');
      return ok;
    },
    [commitScenario],
  );

  const handleApplyRecommendations = useCallback(() => {
    if (!analysis || !process) return;
    if (analysis.verdict === 'improve') {
      applyExternalScenario(analysis.recommended, 'Рекомендации проверены и применены в To-Be. Эффект — гипотеза, не доказанный результат.');
    } else {
      applyExternalScenario(emptyScenario(process), 'Процесс оставлен как есть: сценарий пуст, To-Be совпадает с As-Is.');
    }
  }, [analysis, process, applyExternalScenario]);

  const handleKeepAsIs = useCallback(() => {
    if (!process) return;
    applyExternalScenario(emptyScenario(process), 'Процесс оставлен как есть. To-Be совпадает с As-Is; ожидание и структура не изменены.');
  }, [process, applyExternalScenario]);

  const handleApplyPlan = useCallback(
    (plan: GoalPlan) => {
      if (!plan.scenario) return;
      const level = plan.level;
      applyExternalScenario(
        plan.scenario,
        `План уровня «${level}» проверен и применён в To-Be. Это сценарная гипотеза, не доказанный результат.`,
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
        if (stale()) {
          setNotice({ kind: 'info', text: 'Импорт сценария отменён: процесс или сценарий уже изменился.' });
          return;
        }
        setExternalIssues([
          { severity: 'error', code: 'file.read', message: 'Не удалось прочитать файл сценария.', path: '' },
        ]);
        setNotice({ kind: 'error', text: 'Не удалось прочитать файл сценария.' });
        return;
      }
      if (stale()) {
        setNotice({ kind: 'info', text: 'Импорт сценария отменён: процесс или сценарий уже изменился.' });
        return;
      }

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
      if (stale()) {
        setNotice({ kind: 'info', text: 'Импорт сценария отменён: процесс или сценарий уже изменился.' });
        return;
      }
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
      setTab('to-be');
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
    setNotice({ kind: 'ok', text: 'Сценарий экспортирован как JSON по to_be.schema.json.' });
  }, [process, scenario]);

  const openProcessPicker = useCallback(() => processFileRef.current?.click(), []);
  const handleSelect = useCallback((stepId: string) => setSelectedStepId(stepId), []);

  return (
    <div className="app" data-testid="app-shell">
      <AppHeader process={process} onImport={openProcessPicker} />

      {process && analysis && (
        <Tabs
          active={tab}
          onChange={setTab}
          process={process}
          analysis={analysis}
          scenario={scenario}
        />
      )}

      <main className="app-main">
        {process && scenario && analysis && scenarioIssues.length > 0 && tab === 'to-be' && (
          <ScenarioAlert issues={scenarioIssues} />
        )}

        {!process && (
          <EmptyState
            samples={SAMPLES}
            importIssues={importIssues}
            sourceName={sourceName}
            onPickFile={openProcessPicker}
            onFile={(file) => void loadProcessFile(file)}
            onLoadSample={loadSample}
          />
        )}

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

function ScenarioAlert({ issues }: { issues: readonly Issue[] }) {
  const counts = issueCounts(issues);
  const errors = errorsOf(issues);
  const warnings = warningsOf(issues);
  const summary = [
    counts.errors > 0 ? `${counts.errors} ${plural(counts.errors, 'ошибка', 'ошибки', 'ошибок')}` : null,
    counts.warnings > 0 ? `${counts.warnings} ${plural(counts.warnings, 'предупреждение', 'предупреждения', 'предупреждений')}` : null,
  ].filter(Boolean).join(', ');
  return (
    <details className={`scenario-alert${counts.errors > 0 ? ' has-errors' : ''}`} open={counts.errors > 0} data-testid="scenario-alert">
      <summary>
        <Icon name={counts.errors > 0 ? 'alert' : 'info'} size={15} />
        <span>
          {counts.errors > 0
            ? `Черновик сценария не применён: ${summary}. Показан последний валидный сценарий.`
            : `Сценарий применён с предупреждениями: ${summary}.`}
        </span>
        <span className="scenario-alert-hint">подробности</span>
      </summary>
      {errors.length > 0 && <IssueList issues={errors} dense showCodes testId="scenario-errors-list" />}
      {warnings.length > 0 && <IssueList issues={warnings} dense showCodes testId="scenario-warnings-list" />}
    </details>
  );
}
