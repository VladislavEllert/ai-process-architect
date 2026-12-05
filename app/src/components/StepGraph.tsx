import { useEffect, useMemo, useState } from 'react';
import {
  Background,
  BackgroundVariant,
  Controls,
  MarkerType,
  ReactFlow,
  type Edge,
  type NodeTypes,
} from '@xyflow/react';
import type { ProcessSnapshot, ToBe } from '../core/model';
import type { ReadonlyStep } from '../lib/types';
import type { Analysis } from '../core/model';
import { StepNode, type StepFlowNode, type StepNodeData } from './StepNode';

const nodeTypes = { step: StepNode } satisfies NodeTypes;

const NODE_GAP_X = 264;
const NODE_GAP_Y = 214;
const NODE_WIDTH = 232;

type Side = 'top' | 'right' | 'bottom' | 'left';

function layoutFor(
  index: number,
  total: number,
  perRow: number,
): { x: number; y: number; source: Side | null; target: Side | null } {
  const row = Math.floor(index / perRow);
  const col = index % perRow;
  const x = (row % 2 === 0 ? col : perRow - 1 - col) * NODE_GAP_X;
  const y = row * NODE_GAP_Y;
  const horizontalSource: Side = row % 2 === 0 ? 'right' : 'left';
  const horizontalTarget: Side = row % 2 === 0 ? 'left' : 'right';
  const lastInRow = col === perRow - 1;
  const firstInRow = col === 0;
  const source = index >= total - 1 ? null : lastInRow ? 'bottom' : horizontalSource;
  const target = index === 0 ? null : firstInRow ? 'top' : horizontalTarget;
  return { x, y, source, target };
}

interface StepGraphProps {
  process: ProcessSnapshot;
  mode: 'as-is' | 'to-be';
  toBe?: ToBe;
  selectedStepId: string | null;
  onSelect: (stepId: string) => void;
  analysis: Analysis;
}

export function StepGraph({ process, mode, toBe, selectedStepId, onSelect, analysis }: StepGraphProps) {
  const [viewportWidth, setViewportWidth] = useState(() =>
    typeof window === 'undefined' ? 1440 : window.innerWidth,
  );

  useEffect(() => {
    const onResize = () => setViewportWidth(window.innerWidth);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // 2 columns on phones, 3 when the inspector moves below the canvas, 5 on desktop.
  // Both layers use the same layout for the current width.
  const perRow = viewportWidth <= 760 ? 2 : viewportWidth <= 1320 ? 3 : 5;

  const waitIds = useMemo(() => new Set(analysis.findings.filter((f) => f.kind === 'waiting_bottleneck').map((f) => f.step_id)), [analysis]);
  const recommendedIds = useMemo(
    () => new Set(analysis.decisions.filter((d) => d.verdict === 'change').map((d) => d.step_id)),
    [analysis],
  );
  const steps: readonly ReadonlyStep[] = mode === 'to-be' && toBe ? toBe.steps : process.steps;

  const nodes: StepFlowNode[] = useMemo(
    () =>
      steps.map((step, index) => {
        const { x, y, source, target } = layoutFor(index, steps.length, perRow);
        const data: StepNodeData = {
          step,
          index,
          total: steps.length,
          mode,
          selected: step.step_id === selectedStepId,
          recommended: recommendedIds.has(step.step_id),
          bottleneck: waitIds.has(step.step_id),
          sourceSide: source,
          targetSide: target,
          onSelect,
        };
        return {
          // Internal React Flow IDs stay short and safe even when business IDs
          // contain arrows, quotes or non-ASCII characters. The step_id lives in data.
          id: `n${index}`,
          type: 'step',
          position: { x, y },
          width: NODE_WIDTH,
          height: 206,
          data,
          draggable: false,
          selectable: false,
          focusable: false,
          style: { width: NODE_WIDTH },
          ariaLabel: `Этап ${index + 1}: ${step.name}`,
        };
      }),
    [steps, mode, selectedStepId, recommendedIds, waitIds, onSelect, perRow],
  );

  const edges: Edge[] = useMemo(() => {
    const indexByStepId = new Map(steps.map((step, index) => [step.step_id, index]));
    return steps.flatMap((step, sourceIndex) =>
      step.next_steps.flatMap((target, edgeIndex) => {
        const targetIndex = indexByStepId.get(target);
        if (targetIndex === undefined) return [];
        return [{
          // Position-based IDs are collision-free even when step IDs contain "->".
          id: `edge-${sourceIndex}-${edgeIndex}`,
          source: `n${sourceIndex}`,
          target: `n${targetIndex}`,
          type: 'smoothstep',
          selectable: false,
          focusable: false,
          style: { stroke: 'var(--graph-edge)', strokeWidth: 1.6 },
          markerEnd: { type: MarkerType.ArrowClosed, color: 'var(--graph-edge)', width: 15, height: 15 },
        }];
      }),
    );
  }, [steps]);

  return (
    <ReactFlow
      key={`layout-${perRow}`}
      nodes={nodes}
      edges={edges}
      nodeTypes={nodeTypes}
      onNodeClick={(_, node) => onSelect((node.data as StepNodeData).step.step_id)}
      nodesDraggable={false}
      nodesConnectable={false}
      nodesFocusable={false}
      edgesFocusable={false}
      elementsSelectable={false}
      edgesReconnectable={false}
      deleteKeyCode={null}
      fitView
      fitViewOptions={{ padding: 0.16, maxZoom: 1.1 }}
      minZoom={0.12}
      maxZoom={1.4}
      proOptions={{ hideAttribution: true }}
      className="step-graph"
    >
      <Background variant={BackgroundVariant.Dots} gap={22} size={1} color="var(--graph-dot)" />
      <Controls showInteractive={false} position="bottom-left" />
    </ReactFlow>
  );
}
