// Единственное место форматирования чисел для интерфейса. Расчёты не округляются.

const minutesFmt = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 });
const moneyFmt = new Intl.NumberFormat('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const percentFmt = new Intl.NumberFormat('ru-RU', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

/** 2.9000000000000004 → «2,9»; до двух знаков. */
export const formatMinutes = (v: number): string => `${minutesFmt.format(v)} мин`;

/** Часы — два знака: 14.5 → «14,50 ч». */
export const formatHours = (v: number): string => `${moneyFmt.format(v)} ч`;

/** Рубли — два знака: 1360000 → «1 360 000,00 ₽». */
export const formatRub = (v: number): string => `${moneyFmt.format(v)} ₽`;

/** `null` — база равна нулю, показатель не определён. */
export const formatPercent = (v: number | null): string =>
  v === null ? 'не определён' : `${percentFmt.format(v)} %`;

/** Число без единиц, как в формулах подсказок. */
export const formatNumber = (v: number): string => minutesFmt.format(v);
