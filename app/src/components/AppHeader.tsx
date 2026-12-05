import type { ProcessSnapshot } from '../core/model';
import { ThemeControl } from './ThemeControl';
import { Icon } from './Icon';

interface AppHeaderProps {
  process: ProcessSnapshot | null;
  onImport: () => void;
}

export function AppHeader({ process, onImport }: AppHeaderProps) {
  return (
    <header className="topbar">
      <div className="brand" aria-label="AI Process Architect">
        <span className="brand-mark" aria-hidden="true">
          <svg width="18" height="18" viewBox="0 0 20 20" fill="none">
            <path d="M4 6.5h5.2M10.8 6.5H16M4 13.5h12" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
            <circle cx="4" cy="6.5" r="1.8" fill="currentColor" />
            <circle cx="10.4" cy="6.5" r="1.8" fill="currentColor" />
            <circle cx="16" cy="6.5" r="1.8" fill="currentColor" />
            <circle cx="4" cy="13.5" r="1.8" fill="currentColor" />
            <circle cx="16" cy="13.5" r="1.8" fill="currentColor" />
          </svg>
        </span>
        <span className="brand-name">Process Architect</span>
      </div>

      <div className="topbar-process" data-testid="process-title">
        {process ? (
          <>
            <span className="process-chip">{process.process_id}</span>
            <span className="process-name" title={process.name}>{process.name}</span>
          </>
        ) : (
          <span className="process-empty-label">Рабочая область анализа процесса</span>
        )}
      </div>

      <div className="topbar-actions">
        {process && (
          <button type="button" className="btn btn-secondary" onClick={onImport} data-testid="new-import" aria-label="Импорт JSON" title="Импорт JSON">
            <Icon name="upload" size={15} />
            <span>Импорт JSON</span>
          </button>
        )}
        <ThemeControl />
      </div>
    </header>
  );
}
