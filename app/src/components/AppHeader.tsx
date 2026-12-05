import type { ReactNode, Ref } from 'react';
import type { ProcessSnapshot } from '../core/model';
import { ThemeControl } from './ThemeControl';
import { Icon } from './Icon';

interface AppHeaderProps {
  process: ProcessSnapshot | null;
  onImport: () => void;
  onShowSamples: () => void;
  samplesOpen?: boolean;
  samplesButtonRef?: Ref<HTMLButtonElement>;
  children?: ReactNode;
}

export function AppHeader({ process, onImport, onShowSamples, samplesOpen = false, samplesButtonRef, children }: AppHeaderProps) {
  return (
    <header className="app-header">
      <div className="container topbar">
        {process && !samplesOpen ? (
          <button type="button" className="brand" onClick={onShowSamples} title="К примерам и загрузке процесса" data-testid="brand-home">
            Process Architect
          </button>
        ) : (
          <div className="brand">Process Architect</div>
        )}

        <div className="topbar-process" data-testid="process-title">
          {process && (
            <span className="process-name" title={process.description ?? process.name}>{process.name}</span>
          )}
        </div>

        <div className="topbar-actions">
          {process && (
            <>
              {!samplesOpen && (
                <button
                  ref={samplesButtonRef}
                  type="button"
                  className="btn btn-ghost"
                  onClick={onShowSamples}
                  data-testid="show-samples"
                  title="Открыть примеры процессов"
                >
                  К примерам
                </button>
              )}
              <button type="button" className="btn btn-secondary" onClick={onImport} data-testid="new-import" aria-label="Импорт JSON" title="Импорт JSON">
                <Icon name="upload" size={16} />
                <span className="btn-label">Импорт JSON</span>
              </button>
            </>
          )}
          <ThemeControl />
        </div>
      </div>
      {children}
    </header>
  );
}
