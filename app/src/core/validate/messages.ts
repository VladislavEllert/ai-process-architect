// Перевод ошибок JSON Schema в понятные сообщения по-русски.
import type { Issue } from '../model';
import type { SchemaError } from '../schemas';

const TYPE_RU: Record<string, string> = {
  integer: 'целым числом',
  number: 'числом',
  string: 'строкой',
  array: 'массивом',
  object: 'объектом',
  boolean: 'логическим значением',
};

const TIME_FIELDS = new Set(['processing_min', 'waiting_min', 'processing_factor', 'waiting_factor']);

function valueAt(data: unknown, pointer: string): unknown {
  let cur: unknown = data;
  for (const part of pointer.split('/').slice(1)) {
    if (cur === null || typeof cur !== 'object') return undefined;
    cur = (cur as Record<string, unknown>)[part.replace(/~1/g, '/').replace(/~0/g, '~')];
  }
  return cur;
}

const show = (v: unknown): string =>
  typeof v === 'string' ? `«${v}»` : typeof v === 'number' && !Number.isFinite(v) ? 'не число' : v === undefined ? 'пусто' : JSON.stringify(v);

/** «поле «x»», «элемент 2» или «содержимое» для корня. */
const subject = (pointer: string): string => {
  const last = pointer.split('/').pop() ?? '';
  if (last === '') return 'содержимое';
  if (/^\d+$/.test(last)) return `элемент ${Number(last) + 1}`;
  return `поле «${last}»`;
};

/** «Этап 2 „Проверка документов“ (s2)» или «Изменение 1 (этап s2)». */
export function locate(data: unknown, pointer: string): { where: string; step_id?: string } {
  const step = /^\/steps\/(\d+)/.exec(pointer);
  if (step) {
    const i = Number(step[1]);
    const s = valueAt(data, `/steps/${i}`) as Record<string, unknown> | undefined;
    const id = typeof s?.step_id === 'string' ? s.step_id : undefined;
    const name = typeof s?.name === 'string' ? ` «${s.name}»` : '';
    return { where: `Этап ${i + 1}${name}${id ? ` (${id})` : ''}`, step_id: id };
  }
  const ov = /^\/step_overrides\/(\d+)/.exec(pointer);
  if (ov) {
    const i = Number(ov[1]);
    const o = valueAt(data, `/step_overrides/${i}`) as Record<string, unknown> | undefined;
    const id = typeof o?.step_id === 'string' ? o.step_id : undefined;
    return { where: `Изменение ${i + 1}${id ? ` (этап ${id})` : ''}`, step_id: id };
  }
  return { where: pointer.startsWith('/comparison_context') ? 'Условия сравнения' : 'Файл' };
}

function describe(e: SchemaError, data: unknown): string | null {
  const field = e.instancePath.split('/').pop() ?? '';
  const value = valueAt(data, e.instancePath);
  const p = e.params as Record<string, unknown>;
  switch (e.keyword) {
    case 'required':
      return `не хватает обязательного поля «${String(p.missingProperty)}»`;
    case 'additionalProperties':
      return `лишнее поле «${String(p.additionalProperty)}»: в схеме его нет`;
    case 'type':
      return `${subject(e.instancePath)} = ${show(value)}: должно быть ${TYPE_RU[String(p.type)] ?? String(p.type)}`;
    case 'minimum':
      if (TIME_FIELDS.has(field) && p.limit === 0) {
        return `поле «${field}» = ${show(value)}: время и множитель не могут быть отрицательными`;
      }
      return `поле «${field}» = ${show(value)}: должно быть не меньше ${String(p.limit)}`;
    case 'maximum':
      return `поле «${field}» = ${show(value)}: должно быть не больше ${String(p.limit)}`;
    case 'minLength':
      return `поле «${field}» не может быть пустой строкой`;
    case 'minItems':
      return field === 'steps' ? 'в процессе должен быть хотя бы один этап' : `в поле «${field}» не хватает элементов`;
    case 'maxItems':
      return field === 'steps'
        ? `в процессе больше ${String(p.limit)} этапов — это предел схемы`
        : `в поле «${field}» больше ${String(p.limit)} элементов`;
    case 'enum':
      return `поле «${field}» = ${show(value)}: допустимые значения — ${(p.allowedValues as unknown[]).join(', ')}`;
    case 'uniqueItems':
      return `в поле «${field}» есть повторяющиеся значения`;
    case 'not':
    case 'if':
      // Взаимоисключение и условные допущения сценария проверяются отдельно с понятным текстом.
      return null;
    default:
      return e.message ?? `нарушено правило схемы «${e.keyword}»`;
  }
}

export function schemaIssues(errors: readonly SchemaError[] | null | undefined, data: unknown): Issue[] {
  const out: Issue[] = [];
  for (const e of errors ?? []) {
    const text = describe(e, data);
    if (text === null) continue;
    // Условные обязательные допущения (`then`) сообщаются отдельным понятным текстом.
    if (e.keyword === 'required' && e.schemaPath.includes('/then/')) continue;
    const { where, step_id } = locate(data, e.instancePath);
    const path =
      e.keyword === 'required'
        ? `${e.instancePath}/${String((e.params as Record<string, unknown>).missingProperty)}`
        : e.keyword === 'additionalProperties'
          ? `${e.instancePath}/${String((e.params as Record<string, unknown>).additionalProperty)}`
          : e.instancePath;
    out.push({ severity: 'error', code: `schema.${e.keyword}`, message: `${where}: ${text}.`, path, step_id });
  }
  return out;
}
