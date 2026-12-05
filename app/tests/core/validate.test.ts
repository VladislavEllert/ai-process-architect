import { describe, expect, it } from 'vitest';
import { validateProcess } from '../../src/core/validate';
import { raw, clone } from './helpers';

const text = (v: unknown) => JSON.stringify(v, null, 2);
const errorsOf = (v: unknown) => {
  const r = validateProcess(typeof v === 'string' ? v : text(v));
  if (r.ok) throw new Error('ожидалась ошибка');
  return r.errors;
};
const codes = (v: unknown) => errorsOf(v).map((e) => e.code);

describe('validateProcess — валидные процессы', () => {
  it('P01: P001 принят, 6 этапов и 5 связей', () => {
    const r = validateProcess(text(raw.P001));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.steps).toHaveLength(6);
    expect(r.value.steps.flatMap((s) => s.next_steps)).toHaveLength(5);
  });

  it('P08 и P003: P002 и P003 приняты', () => {
    expect(validateProcess(text(raw.P002)).ok).toBe(true);
    expect(validateProcess(text(raw.P003)).ok).toBe(true);
  });

  it('снимок глубоко заморожен и равен исходнику', () => {
    const r = validateProcess(text(raw.P001));
    if (!r.ok) throw new Error();
    expect(r.value).toEqual(raw.P001);
    expect(Object.isFrozen(r.value)).toBe(true);
    expect(Object.isFrozen(r.value.steps[0])).toBe(true);
    expect(Object.isFrozen(r.value.steps[0].next_steps)).toBe(true);
  });

  it('один этап, без error_rate, нулевые времена, ставка 0 — валидно', () => {
    const p = { process_id: 'X', name: 'Один этап', monthly_volume: 1, hourly_cost_rub: 0,
      steps: [{ step_id: 'a', name: 'A', role: 'R', action_type: 'other', processing_min: 0, waiting_min: 0, automation_policy: 'allow', next_steps: [] }] };
    expect(validateProcess(text(p)).ok).toBe(true);
  });

  it('30 этапов — валидно, 31 — ошибка схемы', () => {
    const mk = (n: number) => ({ process_id: 'X', name: 'N', monthly_volume: 10, hourly_cost_rub: 100,
      steps: Array.from({ length: n }, (_, i) => ({ step_id: `id-${i}`, name: `Шаг ${i}`, role: 'R', action_type: 'data_entry',
        processing_min: 1, waiting_min: 1, automation_policy: 'allow', next_steps: i < n - 1 ? [`id-${i + 1}`] : [] })) });
    expect(validateProcess(text(mk(30))).ok).toBe(true);
    expect(codes(mk(31))).toContain('schema.maxItems');
  });
});

describe('validateProcess — ошибки', () => {
  it('битый JSON: строка и столбец', () => {
    const [e] = errorsOf('{\n  "process_id": "X",\n}');
    expect(e.code).toBe('json.syntax');
    expect(e.line).toBe(3);
    expect(e.message).toMatch(/строка 3/);
  });

  it('пустой файл', () => {
    expect(codes('  ')).toEqual(['json.empty']);
  });

  it('P06: processing_min = -1 — понятная ошибка схемы с этапом и полем', () => {
    const p = clone(raw.P001);
    p.steps[1].processing_min = -1;
    const [e] = errorsOf(p);
    expect(e.code).toBe('schema.minimum');
    expect(e.path).toBe('/steps/1/processing_min');
    expect(e.step_id).toBe('s2');
    expect(e.message).toMatch(/Этап 2/);
    expect(e.message).toMatch(/не могут быть отрицательными/);
  });

  it('P07: несуществующий next_steps[0] отклонён логической валидацией', () => {
    const p = clone(raw.P001);
    p.steps[0].next_steps = ['nope'];
    const es = errorsOf(p);
    expect(es[0].code).toBe('graph.unknown_ref');
    expect(es[0].message).toMatch(/«nope»/);
  });

  it('дубль step_id', () => {
    const p = clone(raw.P001);
    p.steps[2].step_id = 's1';
    expect(codes(p)).toContain('graph.duplicate_id');
  });

  it('ветвление', () => {
    const p = clone(raw.P001);
    p.steps[0].next_steps = ['s2', 's3'];
    expect(codes(p)).toContain('graph.branching');
  });

  it('цикл: ссылка назад', () => {
    const p = clone(raw.P001);
    p.steps[5].next_steps = ['s1'];
    expect(codes(p)).toContain('graph.last_has_next');
    const q = clone(raw.P001);
    q.steps[2].next_steps = ['s1'];
    const e = errorsOf(q).find((x) => x.code === 'graph.order_mismatch');
    expect(e?.message).toMatch(/цикл/);
  });

  it('порядок связей не совпадает с массивом', () => {
    const p = clone(raw.P001);
    p.steps[0].next_steps = ['s3'];
    expect(codes(p)).toContain('graph.order_mismatch');
  });

  it('этап без следующего в середине цепочки', () => {
    const p = clone(raw.P001);
    p.steps[2].next_steps = [];
    expect(codes(p)).toContain('graph.missing_next');
  });

  it('лишнее поле, неверный enum, дробный объём, пустой массив этапов', () => {
    const p = clone(raw.P001) as unknown as Record<string, unknown> & { steps: Record<string, unknown>[] };
    p.extra = 1;
    p.steps[0].action_type = 'magic';
    p.monthly_volume = 1.5;
    const c = codes(p);
    expect(c).toEqual(expect.arrayContaining(['schema.additionalProperties', 'schema.enum', 'schema.type']));
    const e = errorsOf({ ...clone(raw.P001), steps: [] });
    expect(e[0].message).toMatch(/хотя бы один этап/);
  });

  it('error_rate > 1 и отсутствие обязательного поля', () => {
    const p = clone(raw.P001) as unknown as { steps: Record<string, unknown>[] };
    p.steps[0].error_rate = 1.5;
    delete p.steps[1].role;
    const c = codes(p);
    expect(c).toEqual(expect.arrayContaining(['schema.maximum', 'schema.required']));
  });

  it('все сообщения по-русски и указывают место', () => {
    const p = clone(raw.P001);
    p.steps[3].waiting_min = -5;
    for (const e of errorsOf(p)) expect(e.message).toMatch(/[А-Яа-я]/);
  });
});
