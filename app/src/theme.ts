import { useCallback, useEffect, useState } from 'react';

/** Light is the default; dark is an explicit choice that persists. */
export type ThemePref = 'light' | 'dark';

const STORAGE_KEY = 'apa.theme';

function readPref(): ThemePref {
  try {
    return localStorage.getItem(STORAGE_KEY) === 'dark' ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

export function useTheme() {
  const [pref, setPrefState] = useState<ThemePref>(readPref);

  useEffect(() => {
    document.documentElement.dataset.theme = pref;
    document.documentElement.dataset.themePref = pref;
    document.documentElement.style.colorScheme = pref;
  }, [pref]);

  const nextPref: ThemePref = pref === 'dark' ? 'light' : 'dark';

  const cycle = useCallback(() => {
    setPrefState(nextPref);
    try {
      localStorage.setItem(STORAGE_KEY, nextPref);
    } catch {
      /* explicit choice is still applied for this session */
    }
  }, [nextPref]);

  return { pref, nextPref, cycle };
}
