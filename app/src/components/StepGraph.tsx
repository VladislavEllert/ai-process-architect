import { useEffect, useMemo } from 'react';
import {
  BaseEdge,
  Controls,
  MarkerType,
  Position,
  ReactFlow,
  getSmoothStepPath,
  useReactFlow,
  type Edge,
  type EdgeProps,
  type EdgeTypes,
  type NodeTypes,
} from '@xyflow/react';
import type { ProcessSnapshot, ToBe } from '../core/model';
import type { ReadonlyStep } from '../lib/types';
import type { Analysis } from '../core/model';
import { StepNode, type StepFlowNode, type StepNodeData } from './StepNode';

const nodeTypes = { step: StepNode } satisfies NodeTypes;

const POSITION: Record<Side, Position> = { top: Position.Top, right: Position.Right, bottom: Position.Bottom, left: Position.Left };

type EndPoint = { x: number; y: number; side: Side };
type LayoutEdge = Edge<{ from: EndPoint; to: EndPoint }, 'layout'>;

/** Midpoint of a node side in flow coordinates. */
function sidePoint(x: number, y: number, side: Side): EndPoint {
  if (side === 'top') return { x: x + NODE_WIDTH / 2, y, side };
  if (side === 'bottom') return { x: x + NODE_WIDTH / 2, y: y + NODE_HEIGHT, side };
  if (side === 'left') return { x, y: y + NODE_HEIGHT / 2, side };
  return { x: x + NODE_WIDTH, y: y + NODE_HEIGHT / 2, side };
}

/**
 * Edge drawn between ends computed from the layout, not from measured handles: the page is
 * CSS-zoomed on wide screens and React Flow's handle measurement would be off by that factor.
 */
function LayoutEdgePath({ data, markerEnd, style }: EdgeProps<LayoutEdge>) {
  if (!data) return null;
  const [path] = getSmoothStepPath({
    sourceX: data.from.x,
    sourceY: data.from.y,
    sourcePosition: POSITION[data.from.side],
    targetX: data.to.x,
    targetY: data.to.y,
    targetPosition: POSITION[data.to.side],
    borderRadius: 10,
  });
  return <BaseEdge path={path} markerEnd={markerEnd} style={style} />;
}

const edgeTypes = { layout: LayoutEdgePath } satisfies EdgeTypes;

// Node box in CSS px. The canvas is sized so the graph renders at 1:1 when it fits.
export const NODE_WIDTH = 240;
export const NODE_HEIGHT = 148;
const GAP_X = 56;
const GAP_Y = 48;
const PAD = 24;
// One column (phones) reads as a vertical list, so it may grow taller before scaling.
const MAX_HEIGHT = 1100;
const MAX_HEIGHT_SINGLE_COLUMN = 2600;
// On touch screens a swipe over the canvas must scroll the page, never pan the graph.
const COARSE_POINTER = typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches;

type Side = 'top' | 'right' | 'bottom' | 'left';

function layoutFor(
  index: number,
  total: number,
  perRow: number,
): { x: number; y: number; source: Side | null; target: Side | null } {
  const row = Math.floor(index / perRow);
  const col = index % perRow;
  const x = (row % 2 === 0 ? col : perRow - 1 - col) * (NODE_WIDTH + GAP_X);
  const y = row * (NODE_HEIGHT + GAP_Y);
  const horizontalSource: Side = row % 2 === 0 ? 'right' : 'left';
  const horizontalTarget: Side = row % 2 === 0 ? 'left' : 'right';
  const lastInRow = col === perRow - 1;
  const firstInRow = col === 0;
  const source = index >= total - 1 ? null : lastInRow ? 'bottom' : horizontalSource;
  const target = index === 0 ? null : firstInRow ? 'top' : horizontalTarget;
  return { x, y, source, target };
}

function graphSize(total: number, perRow: number) {
  const rows = Math.ceil(total / perRow);
  return {
    w: perRow * NODE_WIDTH + (perRow - 1) * GAP_X,
    h: rows * NODE_HEIGHT + (rows - 1) * GAP_Y,
  };
}

export function chooseLayout(total: number, width: number): { perRow: number; height: number; scaled: boolean } {
  const n = Math.max(total, 1);
  let best = { perRow: 1, zoom: 0, h: 0 };
  for (let perRow = 1; perRow <= n; perRow += 1) {
    const { w, h } = graphSize(n, perRow);
    const maxHeight = perRow === 1 ? MAX_HEIGHT_SINGLE_COLUMN : MAX_HEIGHT;
    const zoom = Math.min(1, (width - 2 * PAD) / w, (maxHeight - 2 * PAD) / h);
    // On equal zoom prefer more columns: a wider, shorter graph.
    if (zoom >= best.zoom - 1e-6) best = { perRow, zoom, h };
  }
  return { perRow: best.perRow, height: Math.round(best.h * best.zoom + 2 * PAD), scaled: best.zoom < 1 };
}

/** fitView runs only on mount; refit when the canvas is resized (window, browser zoom). */
function RefitOnResize({ width, height }: { width: number; height: number }) {
  const { fitView } = useReactFlow();
  useEffect(() => {
    void fitView({ padding: PAD / Math.max(width, 1), maxZoom: 1 });
  }, [fitView, width, height]);
  return null;
}

interface StepGraphProps {
  process: ProcessSnapshot;
  mode: 'as-is' | 'to-be';
  toBe?: ToBe;
  /** Inner width of the canvas; the snake layout wraps to fit it. */
  width: number;
  selectedStepId: string | null;
  onSelect: (stepId: string) => void;
  analysis: Analysis;
}

export function StepGraph({ process, mode, toBe, width, selectedStepId, onSelect, analysis }: StepGraphProps) {
  const steps: readonly ReadonlyStep[] = mode === 'to-be' && toBe ? toBe.steps : process.steps;
  // Pick the nodes-per-row count that renders the graph largest (1:1 when it fits).
  // As-Is and To-Be share the canvas width, so they share the layout.
  const { perRow, height, scaled } = chooseLayout(steps.length, width);

  const waitIds = useMemo(() => new Set(analysis.findings.filter((f) => f.kind === 'waiting_bottleneck').map((f) => f.step_id)), [analysis]);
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
          height: NODE_HEIGHT,
          data,
          draggable: false,
          selectable: false,
          focusable: false,
          style: { width: NODE_WIDTH, height: NODE_HEIGHT },
          ariaLabel: `Этап ${index + 1}: ${step.name}`,
        };
      }),
    [steps, mode, selectedStepId, waitIds, onSelect, perRow],
  );

  const edges: LayoutEdge[] = useMemo(() => {
    const indexByStepId = new Map(steps.map((step, index) => [step.step_id, index]));
    const at = (index: number) => layoutFor(index, steps.length, perRow);
    return steps.flatMap((step, sourceIndex) =>
      step.next_steps.flatMap((target, edgeIndex) => {
        const targetIndex = indexByStepId.get(target);
        if (targetIndex === undefined) return [];
        const fromNode = at(sourceIndex);
        const toNode = at(targetIndex);
        return [{
          // Position-based IDs are collision-free even when step IDs contain "->".
          id: `edge-${sourceIndex}-${edgeIndex}`,
          source: `n${sourceIndex}`,
          target: `n${targetIndex}`,
          type: 'layout' as const,
          data: {
            from: sidePoint(fromNode.x, fromNode.y, fromNode.source ?? 'right'),
            to: sidePoint(toNode.x, toNode.y, toNode.target ?? 'left'),
          },
          selectable: false,
          focusable: false,
          style: { stroke: 'var(--graph-edge)', strokeWidth: 1.5 },
          markerEnd: { type: MarkerType.ArrowClosed, color: 'var(--graph-edge)', width: 16, height: 16 },
        }];
      }),
    );
  }, [steps, perRow]);

  return (
    <div style={{ height }}>
      <ReactFlow
        key={`layout-${perRow}`}
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        onNodeClick={(_, node) => onSelect((node.data as StepNodeData).step.step_id)}
        nodesDraggable={false}
        nodesConnectable={false}
        nodesFocusable={false}
        edgesFocusable={false}
        elementsSelectable={false}
        edgesReconnectable={false}
        deleteKeyCode={null}
        // The page scrolls over the canvas and Ctrl+wheel zooms the browser,
        // not the graph; the graph zooms only with the controls.
        zoomOnScroll={false}
        zoomOnPinch={false}
        preventScrolling={false}
        panOnDrag={scaled && !COARSE_POINTER}
        zoomOnDoubleClick={false}
        fitView
        fitViewOptions={{ padding: PAD / Math.max(width, 1), maxZoom: 1 }}
        minZoom={0.2}
        maxZoom={1.5}
        proOptions={{ hideAttribution: true }}
        className="step-graph"
      >
        <RefitOnResize width={width} height={height} />
        {scaled && !COARSE_POINTER && <Controls showInteractive={false} position="bottom-left" />}
      </ReactFlow>
    </div>
  );
}
