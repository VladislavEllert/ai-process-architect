import type { Issue } from '../core/model';

export const errorsOf = (issues: readonly Issue[]): Issue[] => issues.filter((i) => i.severity === 'error');
export const warningsOf = (issues: readonly Issue[]): Issue[] => issues.filter((i) => i.severity === 'warning');
export const hasError = (issues: readonly Issue[]): boolean => issues.some((i) => i.severity === 'error');

export function issueCounts(issues: readonly Issue[]): { errors: number; warnings: number } {
  return { errors: errorsOf(issues).length, warnings: warningsOf(issues).length };
}

/** JSON pointer in words: "/steps/1/next_steps" → "Этап 2 → next_steps". Keys stay as in the file. */
function pathInWords(path: string): string {
  const parts = path.split('/').filter(Boolean).map((p) => p.replace(/~1/g, '/').replace(/~0/g, '~'));
  const words: string[] = [];
  for (let i = 0; i < parts.length; i += 1) {
    const next = parts[i + 1];
    if (next !== undefined && /^\d+$/.test(next)) {
      const n = Number(next) + 1;
      words.push(parts[i] === 'steps' ? `Этап ${n}` : parts[i] === 'step_overrides' ? `Правка ${n}` : `${parts[i]} № ${n}`);
      i += 1;
    } else {
      words.push(/^\d+$/.test(parts[i]) ? `№ ${Number(parts[i]) + 1}` : parts[i]);
    }
  }
  return words.join(' → ');
}

/** Where the problem is, for a person fixing the file: a line, or a place named in words. */
export function issueWhere(issue: Issue): string {
  if (issue.line !== undefined && issue.column !== undefined) return `Строка ${issue.line}, столбец ${issue.column}`;
  if (!issue.path) return 'Файл';
  const place = pathInWords(issue.path);
  // The step is already named by its number in the path; its ID only helps elsewhere.
  return issue.step_id && !/^\/steps\/\d+/.test(issue.path) ? `${place} · этап ${issue.step_id}` : place;
}
