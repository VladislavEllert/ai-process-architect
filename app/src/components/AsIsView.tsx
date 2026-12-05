import type { Analysis, ProcessSnapshot } from '../core/model';
import { computeKpi } from '../core';
import { AsIsInspector } from './Inspector';
import { CanvasPanel } from './CanvasPanel';
import { KpiStrip } from './KpiStrip';
import { WaitBar } from './WaitBar';
import { plural } from '../lib/format';
import { Icon } from './Icon';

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
      <div className="view-head">
        <div>
          <div className="eyebrow">Исходный снимок</div>
          <h1 className="view-title">As-Is</h1>
          <p className="view-sub">
            {process.steps.length} {plural(process.steps.length, 'этап', 'этапа', 'этапов')},{' '}
            {process.steps.reduce((a, s) => a + s.next_steps.length, 0)} {plural(process.steps.reduce((a, s) => a + s.next_steps.length, 0), 'связь', 'связи', 'связей')}.
            KPI считаются ядром по опубликованным формулам; исходный JSON не изменяется.
          </p>
        </div>
        <button type="button" className="btn btn-secondary" onClick={onOpenAnalysis}>
          Перейти к анализу
          <Icon name="arrow-right" size={15} />
        </button>
      </div>

      <KpiStrip metrics={metrics} context={context} original />

      <div className="workspace">
        <div className="workspace-main">
          <CanvasPanel
            process={process}
            mode="as-is"
            analysis={analysis}
            selectedStepId={selectedStepId}
            onSelect={onSelect}
          />
          <WaitBar
            steps={process.steps}
            metrics={metrics}
            selectedStepId={selectedStepId}
            bottleneckIds={new Set(analysis.findings.filter((f) => f.kind === 'waiting_bottleneck').map((f) => f.step_id))}
            onSelect={onSelect}
          />
        </div>
        <AsIsInspector
          process={process}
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
