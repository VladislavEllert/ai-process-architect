import { useTheme } from '../theme';
import { Icon } from './Icon';

export function ThemeControl() {
  const { pref, nextPref, cycle } = useTheme();
  const label = nextPref === 'dark' ? 'Включить тёмную тему' : 'Включить светлую тему';
  return (
    <button
      type="button"
      className="icon-btn theme-btn"
      onClick={cycle}
      title={label}
      aria-label={label}
      data-testid="theme-toggle"
      data-theme-pref={pref}
    >
      <Icon name={pref === 'dark' ? 'sun' : 'moon'} size={20} />
    </button>
  );
}
