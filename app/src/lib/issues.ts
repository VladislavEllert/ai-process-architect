import type { Issue } from '../core/model';

export const errorsOf = (issues: readonly Issue[]): Issue[] => issues.filter((i) => i.severity === 'error');
export const warningsOf = (issues: readonly Issue[]): Issue[] => issues.filter((i) => i.severity === 'warning');
export const hasError = (issues: readonly Issue[]): boolean => issues.some((i) => i.severity === 'error');

export function issueCounts(issues: readonly Issue[]): { errors: number; warnings: number } {
  return { errors: errorsOf(issues).length, warnings: warningsOf(issues).length };
}

export function issueWhere(issue: Issue): string {
  const location = issue.line !== undefined && issue.column !== undefined
    ? `Строка ${issue.line}, столбец ${issue.column}`
    : issue.path
      ? issue.path
      : 'Файл';
  return issue.step_id ? `${location} · этап ${issue.step_id}` : location;
}
