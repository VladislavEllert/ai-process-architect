import type { Issue } from '../core/model';
import { errorsOf, issueWhere, warningsOf } from '../lib/issues';
import { fieldMessage } from '../lib/fieldErrors';

interface IssueListProps {
  issues: readonly Issue[];
  title?: string;
  dense?: boolean;
  testId?: string;
  /** Show where in the file the problem is (path or line). Useful only for imported files. */
  showWhere?: boolean;
}

export function IssueList({ issues, title, dense = false, testId = 'issue-list', showWhere = false }: IssueListProps) {
  if (issues.length === 0) return null;
  const errors = errorsOf(issues);
  const warnings = warningsOf(issues);
  return (
    <div className={dense ? 'issue-list-wrap dense' : 'issue-list-wrap'} data-testid={testId} aria-live="polite">
      {title && <div className="issue-list-title">{title}</div>}
      <ul className="issue-list">
        {errors.map((issue, i) => (
          <IssueRow key={`e-${i}`} issue={issue} showWhere={showWhere} />
        ))}
        {warnings.map((issue, i) => (
          <IssueRow key={`w-${i}`} issue={issue} showWhere={showWhere} />
        ))}
      </ul>
    </div>
  );
}

function IssueRow({ issue, showWhere }: { issue: Issue; showWhere: boolean }) {
  const kind = issue.severity === 'error' ? 'Ошибка' : 'Предупреждение';
  return (
    <li className={`issue issue-${issue.severity}`} data-error-path={issue.path} title={issue.code}>
      <span className="issue-dot" role="img" aria-label={kind} />
      <span className="issue-body">
        <span className="issue-message">{issue.message}</span>
        {/* "Файл" alone says nothing: show the place only when it is a line or a field. */}
        {showWhere && issueWhere(issue) !== 'Файл' && <span className="issue-meta">{issueWhere(issue)}</span>}
      </span>
    </li>
  );
}

/** One short line under a form field. */
export function FieldError({ issue, id, label }: { issue: Issue | undefined; id?: string; label?: string }) {
  if (!issue) return null;
  const text = fieldMessage(issue);
  return (
    <p className={issue.severity === 'error' ? 'field-error' : 'field-error is-warning'} id={id} data-error-path={issue.path} role="alert">
      {label ? `${label}: ${text.charAt(0).toLowerCase()}${text.slice(1)}` : text}
    </p>
  );
}
