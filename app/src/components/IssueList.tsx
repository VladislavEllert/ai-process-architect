import type { Issue } from '../core/model';
import { errorsOf, issueWhere, warningsOf } from '../lib/issues';

interface IssueListProps {
  issues: readonly Issue[];
  title?: string;
  dense?: boolean;
  testId?: string;
  showCodes?: boolean;
}

export function IssueList({ issues, title, dense = false, testId = 'issue-list', showCodes = false }: IssueListProps) {
  if (issues.length === 0) return null;
  const errors = errorsOf(issues);
  const warnings = warningsOf(issues);
  return (
    <div className={dense ? 'issue-list-wrap dense' : 'issue-list-wrap'} data-testid={testId} aria-live="polite">
      {title && <div className="issue-list-title">{title}</div>}
      <ul className="issue-list">
        {errors.map((issue, i) => (
          <IssueRow key={`e-${i}`} issue={issue} showCodes={showCodes} />
        ))}
        {warnings.map((issue, i) => (
          <IssueRow key={`w-${i}`} issue={issue} showCodes={showCodes} />
        ))}
      </ul>
    </div>
  );
}

function IssueRow({ issue, showCodes }: { issue: Issue; showCodes: boolean }) {
  return (
    <li className={`issue issue-${issue.severity}`}>
      <span className={`issue-severity issue-severity-${issue.severity}`}>
        {issue.severity === 'error' ? 'Ошибка' : 'Предупреждение'}
      </span>
      <span className="issue-body">
        <span className="issue-message">{issue.message}</span>
        <span className="issue-meta">
          <code>{issueWhere(issue)}</code>
          {showCodes && <span className="issue-code">{issue.code}</span>}
        </span>
      </span>
    </li>
  );
}
