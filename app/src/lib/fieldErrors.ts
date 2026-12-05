import type { Issue } from '../core/model';

/**
 * Inline form errors. The core speaks in JSON paths and field keys; next to a form field
 * the user only needs a short Russian sentence. The original path stays on the element
 * as `data-error-path` for tests and debugging, never as visible text.
 */

/** Messages for "missing text" errors, keyed by the last path segment. */
const REQUIRED_TEXT: Record<string, string> = {
  rationale: 'Напишите, почему эта технология подходит этапу.',
  processing_assumption: 'Объясните, почему изменится время.',
  waiting_assumption: 'Объясните, почему сократится ожидание.',
  human_control: 'Укажите, кто и как проверяет результат.',
};

/** A required field that is simply empty (not a typo or a policy violation). */
export function isRequiredTextIssue(issue: Issue): boolean {
  if (issue.severity !== 'error') return false;
  // An empty number field right after choosing a mode is not a typo yet.
  return lastSegment(issue.path) in REQUIRED_TEXT || issue.message.includes('Укажите значение');
}

export const lastSegment = (path: string): string => path.split('/').pop() ?? '';

/** Strip "Этап 3 «…» (id): ", "Объём: ", "Поле «…»: " prefixes that repeat what the field already shows. */
function stripPrefixes(message: string): string {
  let text = message
    .replace(/^(Этап|Изменение)[^:]*:\s*/u, '')
    .replace(/^(Объём|Ставка):\s*/u, '')
    .replace(/^Поле «[^»]+»:\s*/u, '')
    .replace(/^Укажите значение для поля «[^»]+»\./u, 'Укажите значение.');
  // Field keys in parentheses are noise next to the field itself.
  text = text.replace(/\s*\((processing_assumption|waiting_assumption|rationale|human_control)\)/gu, '');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function fieldMessage(issue: Issue): string {
  const key = lastSegment(issue.path);
  if (issue.severity === 'error' && REQUIRED_TEXT[key]) return REQUIRED_TEXT[key];
  return stripPrefixes(issue.message);
}

/** First issue whose path ends with one of the given field keys. */
export function issueFor(issues: readonly Issue[], ...keys: string[]): Issue | undefined {
  const sorted = [...issues].sort((a, b) => (a.severity === b.severity ? 0 : a.severity === 'error' ? -1 : 1));
  return sorted.find((issue) => keys.includes(lastSegment(issue.path)));
}
