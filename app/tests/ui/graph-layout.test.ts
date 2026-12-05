import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { chooseLayout } from '../../src/components/StepGraph';

describe('раскладка схемы от ширины холста', () => {
  it('6 этапов на десктопе — 3 в ряд без уменьшения', () => {
    expect(chooseLayout(6, 950)).toMatchObject({ perRow: 3, scaled: false });
  });

  it('на телефоне — одна колонка без уменьшения', () => {
    expect(chooseLayout(6, 356)).toMatchObject({ perRow: 1, scaled: false });
  });

  it('один этап и пустой процесс не ломают расчёт', () => {
    expect(chooseLayout(1, 950).perRow).toBe(1);
    expect(chooseLayout(0, 950).perRow).toBe(1);
  });

  it('большой процесс берёт больше колонок, чем помещается 1:1, если так крупнее', () => {
    const layout = chooseLayout(25, 950);
    expect(layout.scaled).toBe(true);
    expect(layout.perRow).toBeGreaterThan(3);
  });

  it('fast-check: высота конечна и не больше лимита, ряд в пределах числа этапов', () => {
    fc.assert(fc.property(fc.integer({ min: 1, max: 200 }), fc.integer({ min: 200, max: 2400 }), (n, w) => {
      const { perRow, height } = chooseLayout(n, w);
      return perRow >= 1 && perRow <= n && Number.isFinite(height) && height > 0 && height <= 2600;
    }));
  });
});
