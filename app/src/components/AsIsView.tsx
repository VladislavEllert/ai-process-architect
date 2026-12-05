import type { Analysis, ProcessSnapshot } from '../core/model';
import { computeKpi } from '../core';
import { AsIsInspector } from './Inspector';
import { CanvasPanel } from './CanvasPanel';
import { KpiStrip } from './KpiStrip';

interface AsIsViewProps {
  process: ProcessSnapshot;
  analysis: Analysis;
  selectedStepId: string | null;
  onSelect: (stepId: string) => void;
  onOpenAnalysis: () => void;
}

export function AsIsView({ process, analysis, selectedStepId, onSelect, onOpenAnalysis }: AsIsViewProps) {
  const context = { monthly_volume: process.monthly_volume, hourly_cost_rub: process.hourly_cost_rub };
  const metrics = computeKpi(process.steps, context);

  return (
    <div className="view" id="panel-as-is" role="tabpanel" aria-labelledby="tab-as-is">
      <h1 className="sr-only">As-Is</h1>
      <KpiStrip metrics={metrics} />

      <div className="workspace">
        <CanvasPanel
          process={process}
          mode="as-is"
          analysis={analysis}
          selectedStepId={selectedStepId}
          onSelect={onSelect}
        />
        <AsIsInspector
          steps={process.steps}
          selectedStepId={selectedStepId}
          analysis={analysis}
          onSelect={onSelect}
          onOpenAnalysis={onOpenAnalysis}
        />
      </div>
    </div>
  );
}
