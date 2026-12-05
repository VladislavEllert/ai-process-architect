import { useEffect, useState } from 'react';
import type { Issue, ProcessSnapshot, Scenario } from '../core/model';
import { isContextOverridden, resolveContext } from '../core';
import { buildContextCandidate, contextDraft } from '../lib/scenarioDraft';
import { hasError } from '../lib/issues';
import { formatContext } from '../lib/format';
import { FieldError } from './IssueList';
import { issueFor } from '../lib/fieldErrors';

interface ContextEditorProps {
  process: ProcessSnapshot;
  scenario: Scenario;
  resetToken: number;
  onCommit: (next: Scenario, issues: Issue[], silent?: boolean) => void;
  onIssues: (issues: Issue[]) => void;
  onDraftChange?: (dirty: boolean) => void;
  onReset: () => void;
}

/** Volume and rate apply to both As-Is and To-Be; minutes per case never change. */
export function ContextEditor({
  process,
  scenario,
  resetToken,
  onCommit,
  onIssues,
  onDraftChange,
  onReset,
}: ContextEditorProps) {
  const [volume, setVolume] = useState(() => contextDraft(process, scenario).volume);
  const [rate, setRate] = useState(() => contextDraft(process, scenario).rate);
  const [issues, setIssues] = useState<Issue[]>([]);

  useEffect(() => {
    const draft = contextDraft(process, scenario);
    setVolume(draft.volume);
    setRate(draft.rate);
    setIssues([]);
    onIssues([]);
    onDraftChange?.(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [process.process_id, resetToken]);

  // Only this editor clears its own indicator; a step draft must survive.
  useEffect(() => () => onDraftChange?.(false), [onDraftChange]);

  const evaluate = (nextVolume: string, nextRate: string, silent: boolean) => {
    const built = buildContextCandidate(process, scenario, nextVolume, nextRate);
    setIssues(built.issues);
    onIssues(built.issues);
    const committed = Boolean(built.scenario && !hasError(built.issues));
    // An invalid local value is a real draft even when the saved scenario is empty.
    onDraftChange?.(!committed);
    if (built.scenario && !hasError(built.issues)) onCommit(built.scenario, built.issues, silent);
    return built;
  };

  const overridden = isContextOverridden(process, resolveContext(process, scenario));
  const volumeIssue = issueFor(issues, 'monthly_volume');
  const rateIssue = issueFor(issues, 'hourly_cost_rub');

  return (
    <div className="context-fields" aria-label="Условия сравнения" role="group" data-testid="context-card"
      title="Объём и ставка действуют на As-Is и To-Be. Минуты на заявку не меняются.">
      <div className="inline-field">
        <label htmlFor="monthly-volume">Заявок в месяц</label>
        <input
          id="monthly-volume"
          type="text"
          inputMode="numeric"
          value={volume}
          onChange={(event) => {
            setVolume(event.target.value);
            evaluate(event.target.value, rate, true);
          }}
          aria-invalid={volumeIssue?.severity === 'error' || undefined}
          aria-describedby={volumeIssue ? 'monthly-volume-error' : undefined}
          data-testid="context-volume"
        />
      </div>
      <div className="inline-field">
        <label htmlFor="hourly-cost">Ставка, ₽/ч</label>
        <input
          id="hourly-cost"
          type="text"
          inputMode="decimal"
          value={rate}
          onChange={(event) => {
            setRate(event.target.value);
            evaluate(volume, event.target.value, true);
          }}
          aria-invalid={rateIssue?.severity === 'error' || undefined}
          aria-describedby={rateIssue ? 'hourly-cost-error' : undefined}
          data-testid="context-rate"
        />
      </div>
      {overridden && (
        <button
          type="button"
          className="btn btn-link"
          onClick={onReset}
          title={`Вернуть исходные: ${formatContext(process.monthly_volume, process.hourly_cost_rub)}`}
          data-testid="context-reset"
        >
          <span data-testid="context-overridden">Вернуть исходные</span>
        </button>
      )}
      {(volumeIssue || rateIssue) && (
        <div className="context-errors" data-testid="context-issues">
          {volumeIssue && <FieldError issue={volumeIssue} id="monthly-volume-error" label="Заявок в месяц" />}
          {rateIssue && <FieldError issue={rateIssue} id="hourly-cost-error" label="Ставка" />}
        </div>
      )}
    </div>
  );
}
