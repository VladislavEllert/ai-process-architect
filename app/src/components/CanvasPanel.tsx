import type { Analysis, ProcessSnapshot, ToBe } from '../core/model';
import { plural } from '../lib/format';
import { StepGraph } from './StepGraph';

interface CanvasPanelProps {
  process: ProcessSnapshot;
  mode: 'as-is' | 'to-be';
  toBe?: ToBe;
  analysis: Analysis;
  selectedStepId: string | null;
  onSelect: (stepId: string) => void;
}

export function CanvasPanel({ process, mode, toBe, analysis, selectedStepId, onSelect }: CanvasPanelProps) {
  const stepCount = mode === 'to-be' && toBe ? toBe.steps.length : process.steps.length;
  const edgeCount = mode === 'to-be' && toBe ? toBe.steps.reduce((a, s) => a + s.next_steps.length, 0) : process.steps.reduce((a, s) => a + s.next_steps.length, 0);

  return (
    <section className="canvas-panel panel" aria-label={`Граф процесса, ${mode === 'as-is' ? 'As-Is' : 'To-Be'}`}>
      <div className="canvas-toolbar">
        <div className="canvas-title">
          <span className="eyebrow">{mode === 'as-is' ? 'As-Is' : 'To-Be'}</span>
          <span className="canvas-meta">{stepCount} {plural(stepCount, 'этап', 'этапа', 'этапов')} · {edgeCount} {plural(edgeCount, 'связь', 'связи', 'связей')} · только просмотр</span>
        </div>
        <div className="canvas-legend">
          <span className="legend-item"><span className="legend-swatch legend-selected" /> выбран</span>
          <span className="legend-item"><span className="legend-swatch legend-warn" /> узкое ожидание</span>
          <span className="legend-item">
            <span className="legend-swatch legend-accent" /> {mode === 'as-is' ? 'рекомендация' : 'изменено'}
          </span>
        </div>
      </div>
      <div className="graph-canvas" data-testid="graph-canvas">
        <StepGraph
          process={process}
          mode={mode}
          toBe={toBe}
          selectedStepId={selectedStepId}
          onSelect={onSelect}
          analysis={analysis}
        />
      </div>
      <div className="canvas-footnote">
        Раскладка «змейкой» по 5 этапов в ряд. Порядок и связи берутся из JSON; структура не редактируется.
      </div>
    </section>
  );
}
