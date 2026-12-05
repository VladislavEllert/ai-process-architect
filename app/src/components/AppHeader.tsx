import type { ReactNode } from 'react';
import type { ProcessSnapshot } from '../core/model';
import { ThemeControl } from './ThemeControl';
import { Icon } from './Icon';

interface AppHeaderProps {
  process: ProcessSnapshot | null;
  onImport: () => void;
  children?: ReactNode;
}

export function AppHeader({ process, onImport, children }: AppHeaderProps) {
  return (
    <header className="app-header">
      <div className="container topbar">
        <div className="brand">Process Architect</div>

        <div className="topbar-process" data-testid="process-title">
          {process && (
            <span className="process-name" title={process.description ?? process.name}>{process.name}</span>
          )}
        </div>

        <div className="topbar-actions">
          {process && (
            <button type="button" className="btn btn-secondary" onClick={onImport} data-testid="new-import" aria-label="Импорт JSON" title="Импорт JSON">
              <Icon name="upload" size={16} />
              <span className="btn-label">Импорт JSON</span>
            </button>
          )}
          <ThemeControl />
        </div>
      </div>
      {children}
    </header>
  );
}
