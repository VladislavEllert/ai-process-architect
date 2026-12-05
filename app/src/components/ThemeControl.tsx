import { useTheme, type ThemePref } from '../theme';
import { Icon, type IconName } from './Icon';

const LABEL: Record<ThemePref, string> = {
  system: 'системная',
  light: 'светлая',
  dark: 'тёмная',
};

const ICON: Record<ThemePref, IconName> = {
  system: 'monitor',
  light: 'sun',
  dark: 'moon',
};

export function ThemeControl() {
  const { pref, nextPref, cycle } = useTheme();
  return (
    <button
      type="button"
      className="btn btn-ghost theme-toggle"
      onClick={cycle}
      title={`Тема: ${LABEL[pref]}. Нажмите, чтобы выбрать ${LABEL[nextPref]}.`}
      aria-label={`Тема: ${LABEL[pref]}. Переключить на ${LABEL[nextPref]}.`}
      data-testid="theme-toggle"
      data-theme-pref={pref}
    >
      <Icon name={ICON[pref]} size={15} />
      <span className="theme-toggle-label">{LABEL[pref]}</span>
    </button>
  );
}
