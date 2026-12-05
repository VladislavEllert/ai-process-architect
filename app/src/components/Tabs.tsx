import { useRef } from 'react';
import type { Analysis, ProcessSnapshot, Scenario } from '../core/model';
import { plural } from '../lib/format';

export type TabId = 'as-is' | 'analysis' | 'to-be' | 'goal';

interface TabsProps {
  active: TabId;
  onChange: (tab: TabId) => void;
  process: ProcessSnapshot;
  analysis: Analysis | null;
  scenario: Scenario | null;
}

const TABS: { id: TabId; label: string }[] = [
  { id: 'as-is', label: 'As-Is' },
  { id: 'analysis', label: 'Анализ' },
  { id: 'to-be', label: 'To-Be' },
  { id: 'goal', label: 'Цель' },
];

export function Tabs({ active, onChange, process, analysis, scenario }: TabsProps) {
  const refs = useRef<Array<HTMLButtonElement | null>>([]);
  const changes = analysis?.decisions.filter((d) => d.verdict === 'change').length ?? 0;
  const overrides = scenario?.step_overrides.length ?? 0;

  const move = (index: number, delta: number) => {
    const next = (index + delta + TABS.length) % TABS.length;
    onChange(TABS[next].id);
    refs.current[next]?.focus();
  };

  return (
    <nav className="tabs" role="tablist" aria-label="Разделы рабочей области">
      {TABS.map((tab, index) => {
        const selected = tab.id === active;
        const badge =
          tab.id === 'analysis' && changes > 0
            ? changes
            : tab.id === 'to-be' && overrides > 0
              ? overrides
              : null;
        return (
          <button
            key={tab.id}
            ref={(node) => {
              refs.current[index] = node;
            }}
            type="button"
            role="tab"
            id={`tab-${tab.id}`}
            aria-selected={selected}
            aria-controls={`panel-${tab.id}`}
            tabIndex={selected ? 0 : -1}
            className={selected ? 'tab is-active' : 'tab'}
            onClick={() => onChange(tab.id)}
            onKeyDown={(event) => {
              if (event.key === 'ArrowRight') {
                event.preventDefault();
                move(index, 1);
              } else if (event.key === 'ArrowLeft') {
                event.preventDefault();
                move(index, -1);
              } else if (event.key === 'Home') {
                event.preventDefault();
                move(index, -index);
              } else if (event.key === 'End') {
                event.preventDefault();
                move(index, TABS.length - 1 - index);
              }
            }}
            data-testid={`tab-${tab.id}`}
          >
            <span>{tab.label}</span>
            {badge !== null && <span className="tab-badge" aria-label={`${badge}`}>{badge}</span>}
          </button>
        );
      })}
      <span className="tabs-meta" title={process.description ?? process.name}>
        {process.steps.length} {plural(process.steps.length, 'этап', 'этапа', 'этапов')} · {process.monthly_volume} заявок/мес
      </span>
    </nav>
  );
}
