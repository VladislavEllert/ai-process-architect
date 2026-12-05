import { useState } from 'react';
import type { Issue } from '../core/model';
import type { Sample } from '../samples';
import { plural } from '../lib/format';
import { IssueList } from './IssueList';
import { Icon } from './Icon';

interface EmptyStateProps {
  samples: readonly Sample[];
  importIssues: readonly Issue[];
  sourceName?: string;
  onPickFile: () => void;
  onFile: (file: File) => void;
  onLoadSample: (sample: Sample) => void;
}

export function EmptyState({ samples, importIssues, sourceName, onPickFile, onFile, onLoadSample }: EmptyStateProps) {
  const [dragActive, setDragActive] = useState(false);
  const hasErrors = importIssues.some((i) => i.severity === 'error');

  return (
    <div className="empty-state" data-testid="empty-state">
      <section className="empty-card panel">
        <div className="empty-heading">
          <div className="eyebrow">Импорт процесса</div>
          <h1>Загрузите JSON процесса</h1>
          <p>
            Один синтетический процесс за раз. Схема и логические связи проверяются локально,
            исходный файл остаётся неизменным.
          </p>
        </div>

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
          <div className="dropzone-icon" aria-hidden="true">
            <Icon name="upload" size={20} />
          </div>
          <div className="dropzone-copy">
            <strong>Перетащите файл сюда</strong>
            <span>или выберите JSON-файл процесса</span>
          </div>
          <button type="button" className="btn btn-primary" onClick={onPickFile} data-testid="pick-process-file">
            Выбрать файл
          </button>
        </div>

        {importIssues.length > 0 && (
          <div className="empty-error" data-testid="import-error">
            <div className="empty-error-heading">
              <Icon name="alert" size={15} />
              <span>{hasErrors ? 'Файл не загружен' : 'Замечания к файлу'}{sourceName ? ` · ${sourceName}` : ''}</span>
            </div>
            <IssueList issues={importIssues} dense showCodes />
          </div>
        )}

        <div className="empty-samples">
          <div className="empty-samples-label">Публичные примеры</div>
          <div className="sample-grid">
            {samples.map((sample) => (
              <button
                key={sample.id}
                type="button"
                className="sample-card"
                onClick={() => onLoadSample(sample)}
                data-testid={`sample-${sample.id}`}
              >
                <span className="sample-id">{sample.id}</span>
                <span className="sample-name">{sample.name}</span>
                <span className="sample-meta">{sample.steps} {plural(sample.steps, 'этап', 'этапа', 'этапов')} · {sample.volume} заявок/мес</span>
              </button>
            ))}
          </div>
        </div>

        <div className="empty-checks">
          <span>Проверяется схема, уникальность <code>step_id</code>, линейность <code>next_steps</code> и неотрицательное время.</span>
        </div>
      </section>
    </div>
  );
}
