// C1: разбор, JSON Schema и логическая валидация процесса (FIELD_GUIDE.md).
import type { Issue, Process, ProcessSnapshot, Result, ValidateProcess } from '../model';
import { parseJson } from '../json';
import { validateProcessSchema } from '../schemas';
import { schemaIssues } from './messages';

export function deepFreeze<T>(value: T): T {
  if (value !== null && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const v of Object.values(value)) deepFreeze(v);
  }
  return value;
}

/** Линейная цепочка в порядке массива: у каждого этапа, кроме последнего, ровно один следующий — следующий элемент. */
export function graphIssues(process: Process): Issue[] {
  const issues: Issue[] = [];
  const steps = process.steps;
  const label = (i: number) => `Этап ${i + 1} «${steps[i].name}» (${steps[i].step_id})`;
  const err = (code: string, i: number, message: string, field = 'next_steps') =>
    issues.push({ severity: 'error', code, message, path: `/steps/${i}/${field}`, step_id: steps[i].step_id });

  const firstIndex = new Map<string, number>();
  steps.forEach((s, i) => {
    const prev = firstIndex.get(s.step_id);
    if (prev !== undefined) {
      err('graph.duplicate_id', i, `${label(i)}: идентификатор «${s.step_id}» уже используется этапом ${prev + 1}. Идентификаторы этапов должны быть уникальными.`, 'step_id');
    } else {
      firstIndex.set(s.step_id, i);
    }
  });
  if (issues.length > 0) return issues;

  steps.forEach((s, i) => {
    const isLast = i === steps.length - 1;
    for (const ref of s.next_steps) {
      if (!firstIndex.has(ref)) {
        err('graph.unknown_ref', i, `${label(i)}: в next_steps ссылка на несуществующий этап «${ref}».`);
      }
    }
    if (s.next_steps.some((r) => !firstIndex.has(r))) return;

    if (isLast) {
      if (s.next_steps.length > 0) {
        err('graph.last_has_next', i, `${label(i)}: это последний этап в массиве, у него не должно быть следующих этапов (next_steps: []).`);
      }
      return;
    }
    const expected = steps[i + 1].step_id;
    if (s.next_steps.length === 0) {
      err('graph.missing_next', i, `${label(i)}: нет следующего этапа, хотя он не последний. Ожидалось next_steps: ["${expected}"].`);
    } else if (s.next_steps.length > 1) {
      err('graph.branching', i, `${label(i)}: несколько следующих этапов (${s.next_steps.join(', ')}). Поддерживается только линейная цепочка.`);
    } else if (s.next_steps[0] !== expected) {
      const target = firstIndex.get(s.next_steps[0])!;
      const kind = target <= i ? 'ссылка назад образует цикл' : 'порядок связей не совпадает с порядком этапов в массиве';
      err('graph.order_mismatch', i, `${label(i)}: следующий этап «${s.next_steps[0]}», а по порядку массива должен быть «${expected}» — ${kind}.`);
    }
  });
  return issues;
}

export const validateProcess: ValidateProcess = (text) => {
  const parsed = parseJson(text);
  if (!parsed.ok) return { ok: false, errors: [parsed.error] };
  return validateProcessValue(parsed.value);
};

/** То же для уже разобранного значения (меню «Примеры», тесты). */
export function validateProcessValue(value: unknown): Result<ProcessSnapshot> {
  if (!validateProcessSchema(value)) {
    return { ok: false, errors: schemaIssues(validateProcessSchema.errors, value) };
  }
  // Значение пришло из JSON, поэтому копия через JSON точна.
  const process = JSON.parse(JSON.stringify(value)) as Process;
  const errors = graphIssues(process);
  if (errors.length > 0) return { ok: false, errors };
  return { ok: true, value: deepFreeze(process) as ProcessSnapshot, warnings: [] };
}
