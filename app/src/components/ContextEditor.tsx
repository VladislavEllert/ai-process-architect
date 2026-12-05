import { useEffect, useState } from 'react';
import type { Issue, ProcessSnapshot, Scenario } from '../core/model';
import { isContextOverridden, resolveContext } from '../core';
import { buildContextCandidate, contextDraft } from '../lib/scenarioDraft';
import { hasError } from '../lib/issues';
import { formatContext } from '../lib/format';
import { IssueList } from './IssueList';

interface ContextEditorProps {
  process: ProcessSnapshot;
  scenario: Scenario;
  resetToken: number;
  onCommit: (next: Scenario, issues: Issue[], silent?: boolean) => void;
  onIssues: (issues: Issue[]) => void;
  onReset: () => void;
}

export function ContextEditor({ process, scenario, resetToken, onCommit, onIssues, onReset }: ContextEditorProps) {
  const [volume, setVolume] = useState(() => contextDraft(process, scenario).volume);
  const [rate, setRate] = useState(() => contextDraft(process, scenario).rate);
  const [issues, setIssues] = useState<Issue[]>([]);

  useEffect(() => {
    const draft = contextDraft(process, scenario);
    setVolume(draft.volume);
    setRate(draft.rate);
    setIssues([]);
    onIssues([]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [process.process_id, resetToken]);

  const evaluate = (nextVolume: string, nextRate: string, silent: boolean) => {
    const built = buildContextCandidate(process, scenario, nextVolume, nextRate);
    setIssues(built.issues);
    onIssues(built.issues);
    if (built.scenario && !hasError(built.issues)) onCommit(built.scenario, built.issues, silent);
    return built;
  };

  const context = resolveContext(process, scenario);
  const overridden = isContextOverridden(process, context);

  return (
    <section className="context-card" aria-label="Условия сравнения" data-testid="context-card">
      <div className="context-row">
        <div className="context-card-head">
          <span className="eyebrow">Условия сравнения</span>
          <span className="context-explainer">Действуют на As-Is и To-Be</span>
        </div>
        <div className="context-fields">
        <div className="field field-inline">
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
            data-testid="context-volume"
          />
        </div>
        <div className="field field-inline">
          <label htmlFor="hourly-cost">Ставка, ₽/час</label>
          <input
            id="hourly-cost"
            type="text"
            inputMode="decimal"
            value={rate}
            onChange={(event) => {
              setRate(event.target.value);
              evaluate(volume, event.target.value, true);
            }}
            data-testid="context-rate"
          />
        </div>
          <div className="context-original">
            <span className="eyebrow">Исходный As-Is</span>
            <span>{formatContext(process.monthly_volume, process.hourly_cost_rub)}</span>
          </div>
        </div>
        <div className="context-actions">
          {overridden && <span className="badge badge-warn" data-testid="context-overridden">контекст изменён</span>}
          <button
            type="button"
            className="btn btn-ghost btn-small"
            onClick={onReset}
            disabled={!overridden}
            data-testid="context-reset"
          >
            Вернуть исходные
          </button>
        </div>
      </div>
      <IssueList issues={issues} dense testId="context-issues" />
      <p className="context-note">
        Объём меняет месячные часы и стоимость обоих состояний; ставка — только стоимость.
        Минуты на заявку не меняются. Это не ROI: расходы на внедрение не учтены.
      </p>
    </section>
  );
}
