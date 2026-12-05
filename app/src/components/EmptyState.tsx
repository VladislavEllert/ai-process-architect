import { useState } from 'react';
import type { Issue } from '../core/model';
import type { Sample } from '../samples';
import { plural } from '../lib/format';
import { formatNumber } from '../core';
import { IssueList } from './IssueList';
import { Icon } from './Icon';

interface EmptyStateProps {
  samples: readonly Sample[];
  importIssues: readonly Issue[];
  sourceName?: string;
  processName?: string;
  onPickFile: () => void;
  onFile: (file: File) => void;
  onLoadSample: (sample: Sample) => void;
  onContinue?: () => void;
}

export function EmptyState({
  samples,
  importIssues,
  sourceName,
  processName,
  onPickFile,
  onFile,
  onLoadSample,
  onContinue,
}: EmptyStateProps) {
  const [dragActive, setDragActive] = useState(false);
  const hasErrors = importIssues.some((i) => i.severity === 'error');

  return (
    <div className="empty-state" data-testid="empty-state">
      <section className="empty-card">
        <div className="empty-heading">
          <h1 id="empty-heading" tabIndex={-1} data-testid="empty-heading">Загрузите процесс</h1>
          <p>Файл проверяется в браузере и никуда не отправляется.</p>
        </div>

        {onContinue && (
          <div className="empty-continue" data-testid="continue-process-card">
            <span>
              {processName ? `Процесс «${processName}» открыт.` : 'Процесс открыт.'}{' '}
              Черновик и выбранный этап сохранены.
            </span>
            <button type="button" className="btn btn-primary" onClick={onContinue} data-testid="continue-process">
              Продолжить текущий процесс
            </button>
          </div>
        )}

        <div
          className={`dropzone${dragActive ? ' is-drag' : ''}`}
          onDragOver={(event) => {
            event.preventDefault();
            setDragActive(true);
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={(event) => {
            event.preventDefault();
            setDragActive(false);
            const file = event.dataTransfer.files?.[0];
            if (file) onFile(file);
          }}
          data-testid="import-dropzone"
        >
          <span className="dropzone-icon" aria-hidden="true"><Icon name="upload" size={24} /></span>
          <div className="dropzone-copy">Перетащите JSON-файл сюда или</div>
          <button type="button" className="btn btn-primary" onClick={onPickFile} data-testid="pick-process-file">
            Выбрать файл
          </button>
        </div>

        {importIssues.length > 0 && (
          <div className={hasErrors ? 'empty-error' : 'empty-error is-warning'} data-testid="import-error">
            <div className="empty-error-heading">
              <Icon name="alert" size={16} />
              <span>{hasErrors ? 'Файл не загружен' : 'Замечания к файлу'}</span>
              {sourceName && <span className="empty-error-file" title={sourceName}>{sourceName}</span>}
            </div>
            <IssueList issues={importIssues} dense showWhere />
          </div>
        )}

        <div className="empty-samples">
          <span className="label">Или откройте пример</span>
          <div className="sample-grid">
            {samples.map((sample) => (
              <button
                key={sample.id}
                type="button"
                className="sample-card"
                onClick={() => onLoadSample(sample)}
                data-testid={`sample-${sample.id}`}
              >
                <span className="sample-name">{sample.name}</span>
                <span className="sample-meta">{sample.steps} {plural(sample.steps, 'этап', 'этапа', 'этапов')} · {formatNumber(sample.volume)} заявок/мес</span>
              </button>
            ))}
          </div>
        </div>

      </section>
    </div>
  );
}
