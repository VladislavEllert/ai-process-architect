import { useLayoutEffect, useRef, useState } from 'react';
import type { Analysis, ProcessSnapshot, ToBe } from '../core/model';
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
  const ref = useRef<HTMLDivElement | null>(null);
  const [width, setWidth] = useState(0);

  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    setWidth(element.clientWidth);
    const observer = new ResizeObserver(([entry]) => setWidth(Math.round(entry.contentRect.width)));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  return (
    <section className="canvas-panel panel" aria-label={`Схема процесса, ${mode === 'as-is' ? 'As-Is' : 'To-Be'}`}>
      <div className="graph-canvas" ref={ref} data-testid="graph-canvas">
        {width > 0 && (
          <StepGraph
            process={process}
            mode={mode}
            toBe={toBe}
            width={width}
            selectedStepId={selectedStepId}
            onSelect={onSelect}
            analysis={analysis}
          />
        )}
      </div>
    </section>
  );
}
