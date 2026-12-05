import { memo } from 'react';
import { Handle, Position, type Node, type NodeProps } from '@xyflow/react';
import type { ToBeStep } from '../core/model';
import type { ReadonlyStep } from '../lib/types';
import { TECH_LABEL } from '../core';
import { formatMinutes } from '../core';
import { POLICY_SHORT, TECH_SHORT } from '../lib/labels';
import { signedMinutes } from '../lib/format';

export interface StepNodeData extends Record<string, unknown> {
  step: ReadonlyStep;
  index: number;
  total: number;
  mode: 'as-is' | 'to-be';
  selected: boolean;
  bottleneck: boolean;
  sourceSide: 'top' | 'right' | 'bottom' | 'left' | null;
  targetSide: 'top' | 'right' | 'bottom' | 'left' | null;
  onSelect: (stepId: string) => void;
}

export type StepFlowNode = Node<StepNodeData, 'step'>;

const SIDE: Record<'top' | 'right' | 'bottom' | 'left', Position> = {
  top: Position.Top,
  right: Position.Right,
  bottom: Position.Bottom,
  left: Position.Left,
};

/** Colour of a To-Be value: green when it went down, red when it went up. */
function tone(now: number, before: number | undefined): string | undefined {
  if (before === undefined || now === before) return undefined;
  return now < before ? 'tone-better' : 'tone-worse';
}

function StepNodeInner({ data }: NodeProps<StepFlowNode>) {
  const { step, index, total, mode, selected, bottleneck, sourceSide, targetSide, onSelect } = data;
  const toBe = mode === 'to-be' ? (step as unknown as ToBeStep) : null;
  const techFull = toBe?.technology ? TECH_LABEL[toBe.technology] : null;
  const sub = toBe?.technology ? TECH_SHORT[toBe.technology] : step.role;
  const activeTone = tone(step.processing_min, toBe?.original_processing_min);
  const waitTone = tone(step.waiting_min, toBe?.original_waiting_min) ?? (bottleneck ? 'tone-wait' : undefined);

  const parts = [
    `Этап ${index + 1} из ${total}: ${step.name}`,
    `роль ${step.role}`,
    `работа ${formatMinutes(step.processing_min)}`,
    `ожидание ${formatMinutes(step.waiting_min)}`,
    POLICY_SHORT[step.automation_policy],
  ];
  if (toBe && techFull) parts.push(`технология: ${techFull}`);
  if (toBe && toBe.processing_min !== toBe.original_processing_min) {
    parts.push(`активное время ${signedMinutes(toBe.processing_min - toBe.original_processing_min)}`);
  }
  if (toBe && toBe.waiting_min !== toBe.original_waiting_min) {
    parts.push(`ожидание ${signedMinutes(toBe.waiting_min - toBe.original_waiting_min)}`);
  }
  if (bottleneck) parts.push('долгое ожидание');

  return (
    <div
      className={`step-node${selected ? ' is-selected' : ''}`}
      role="button"
      tabIndex={0}
      aria-pressed={selected}
      aria-label={parts.join('. ') + '. Нажмите, чтобы открыть инспектор.'}
      data-testid={`step-node-${step.step_id}`}
      data-step-id={step.step_id}
      onClick={() => onSelect(step.step_id)}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          onSelect(step.step_id);
        }
      }}
    >
      {targetSide && <Handle type="target" position={SIDE[targetSide]} className="graph-handle" isConnectable={false} />}
      <div className="node-name" title={step.name}>{step.name}</div>
      <div className="node-sub" title={techFull ?? step.role}>{sub}</div>
      <div className="node-times">
        <span>
          <small>Работа</small>
          <b className={activeTone}>{formatMinutes(step.processing_min)}</b>
        </span>
        <span title={bottleneck ? 'Долгое ожидание' : undefined}>
          <small>Ожидание</small>
          <b className={waitTone}>{formatMinutes(step.waiting_min)}</b>
        </span>
      </div>
      {sourceSide && <Handle type="source" position={SIDE[sourceSide]} className="graph-handle" isConnectable={false} />}
    </div>
  );
}

export const StepNode = memo(StepNodeInner);
