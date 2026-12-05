import type { Process, ProcessSnapshot, Scenario } from '../../src/core/model';
import { validateProcessValue } from '../../src/core/validate';
import p001 from '../../../fixtures/Test data/processes/P001.json';
import p002 from '../../../fixtures/Test data/processes/P002.json';
import p003 from '../../../fixtures/Test data/processes/P003.json';
import s001 from '../../../fixtures/Test data/scenario_P001_to_be.json';

export const raw = {
  P001: p001 as Process,
  P002: p002 as Process,
  P003: p003 as Process,
  S001: s001 as Scenario,
};

export const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

export function snapshot(p: Process): ProcessSnapshot {
  const r = validateProcessValue(clone(p));
  if (!r.ok) throw new Error(r.errors.map((e) => e.message).join('\n'));
  return r.value;
}

export const scenario = (process_id: string, overrides: Scenario['step_overrides'], extra: Partial<Scenario> = {}): Scenario => ({
  scenario_id: 't',
  process_id,
  name: 'тест',
  step_overrides: overrides,
  ...extra,
});

/** Детерминированный генератор псевдослучайных чисел (mulberry32). */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
