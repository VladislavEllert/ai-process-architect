import { memo } from 'react';
import { Handle, Position, type Node, type NodeProps } from '@xyflow/react';
import type { ToBeStep } from '../core/model';
import type { ReadonlyStep } from '../lib/types';
import { TECH_LABEL } from '../core';
import { formatMinutes } from '../core';
import { ACTION_LABEL, POLICY_TAG, TECH_SHORT } from '../lib/labels';
import { signedMinutes } from '../lib/format';

export interface StepNodeData extends Record<string, unknown> {
  step: ReadonlyStep;
  index: number;
  total: number;
  mode: 'as-is' | 'to-be';
  selected: boolean;
  recommended: boolean;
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

function StepNodeInner({ data }: NodeProps<StepFlowNode>) {
  const { step, index, total, mode, selected, recommended, bottleneck, sourceSide, targetSide, onSelect } = data;
  const toBe = mode === 'to-be' ? (step as unknown as ToBeStep) : null;
  const changed = toBe
    ? toBe.processing_min !== toBe.original_processing_min ||
      toBe.waiting_min !== toBe.original_waiting_min ||
      Boolean(toBe.technology)
    : false;
  const activeDelta = toBe ? toBe.original_processing_min - toBe.processing_min : 0;
  const waitDelta = toBe ? toBe.original_waiting_min - toBe.waiting_min : 0;
  const techLabel = toBe?.technology ? TECH_SHORT[toBe.technology] : null;
  const techFull = toBe?.technology ? TECH_LABEL[toBe.technology] : null;

  const parts = [
    `Этап ${index + 1} из ${total}: ${step.name}`,
    `роль ${step.role}`,
    `работа ${formatMinutes(step.processing_min)}`,
    `ожидание ${formatMinutes(step.waiting_min)}`,
    `политика: ${POLICY_TAG[step.automation_policy]}`,
  ];
  if (toBe && techFull) parts.push(`технология: ${techFull}`);
  if (changed && toBe) {
    if (activeDelta !== 0) parts.push(`экономия активного времени ${signedMinutes(activeDelta)}`);
    if (waitDelta !== 0) parts.push(`изменение ожидания ${signedMinutes(waitDelta)}`);
  }
  if (bottleneck) parts.push('узкое место ожидания');
  if (recommended && mode === 'as-is') parts.push('есть рекомендация анализа');

  return (
    <div
      className={`step-node${selected ? ' is-selected' : ''}${bottleneck ? ' is-bottleneck' : ''}${changed ? ' is-changed' : ''}`}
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
      <div className="node-top">
        <span className="node-index">{String(index + 1).padStart(2, '0')}</span>
        <span className={`node-policy policy-${step.automation_policy}`}>{POLICY_TAG[step.automation_policy]}</span>
      </div>
      <div className="node-name" title={step.name}>{step.name}</div>
      <div className="node-role" title={step.role}>{step.role} · {ACTION_LABEL[step.action_type]}</div>
      <div className="node-times">
        <span className="node-time"><span className="node-time-label">раб.</span> {formatMinutes(step.processing_min)}</span>
        <span className="node-time"><span className="node-time-label">ож.</span> {formatMinutes(step.waiting_min)}</span>
      </div>

      {mode === 'as-is' ? (
        (bottleneck || recommended) && (
          <div className="node-footer">
            {bottleneck && <span className="node-flag node-flag-warn">долгое ожидание</span>}
            {recommended && <span className="node-flag node-flag-accent">рекомендация</span>}
          </div>
        )
      ) : (
        <div className="node-footer node-footer-tobe">
          <span className="node-tech" title={techFull ?? 'Рекомендация не назначена'}>
            {techLabel ?? 'без технологии'}
          </span>
          <span className={activeDelta > 0 ? 'node-delta is-positive' : activeDelta < 0 ? 'node-delta is-negative' : 'node-delta'}>
            {activeDelta === 0 ? 'без изменений' : signedMinutes(activeDelta)}
          </span>
        </div>
      )}

      {sourceSide && <Handle type="source" position={SIDE[sourceSide]} className="graph-handle" isConnectable={false} />}
    </div>
  );
}

export const StepNode = memo(StepNodeInner);
