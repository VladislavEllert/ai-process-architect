import { describe, expect, it } from 'vitest';
import { issueWhere } from '../../src/lib/issues';
import type { Issue } from '../../src/core/model';

const issue = (patch: Partial<Issue>): Issue => ({ severity: 'error', code: 'x', message: 'm', path: '', ...patch } as Issue);

describe('issueWhere', () => {
  it('пишет место словами, а не JSON-путём', () => {
    expect(issueWhere(issue({ path: '/steps/1/next_steps', step_id: 's2' }))).toBe('Этап 2 → next_steps');
    expect(issueWhere(issue({ path: '/step_overrides/0/processing_factor', step_id: 's1' }))).toBe('Правка 1 → processing_factor · этап s1');
    expect(issueWhere(issue({ path: '/steps/0/next_steps/2' }))).toBe('Этап 1 → next_steps № 3');
    expect(issueWhere(issue({ path: '/comparison_context/volume_per_month' }))).toBe('comparison_context → volume_per_month');
  });
  it('строка и столбец важнее пути; без места — «Файл»', () => {
    expect(issueWhere(issue({ path: '/steps', line: 3, column: 7 }))).toBe('Строка 3, столбец 7');
    expect(issueWhere(issue({ path: '' }))).toBe('Файл');
  });
});
