import { formatHours, formatMinutes, formatNumber, formatPercent, formatRub } from '../core';
import type { Signal, Step } from '../core/model';

export const signPrefix = (value: number): string => (value > 0 ? '+' : value < 0 ? '−' : '');

/** +26 мин / −4 мин; ноль без знака. */
export function signed(value: number, formatter: (v: number) => string): string {
  return `${signPrefix(value)}${formatter(Math.abs(value))}`;
}

export const signedMinutes = (value: number): string => signed(value, formatMinutes);
export const signedHours = (value: number): string => signed(value, formatHours);
export const signedRub = (value: number): string => signed(value, formatRub);
export const signedPercent = (value: number): string => signed(value, (v) => formatPercent(v));

/** Никогда не печатаем Infinity/NaN в интерфейсе. */
export function safeMinutes(value: number): string {
  return Number.isFinite(value) ? formatMinutes(value) : '—';
}

export function safeHours(value: number): string {
  return Number.isFinite(value) ? formatHours(value) : '—';
}

export function safeRub(value: number): string {
  return Number.isFinite(value) ? formatRub(value) : '—';
}

export function safeNumber(value: number): string {
  return Number.isFinite(value) ? formatNumber(value) : '—';
}

export function formatSignalValue(signal: Signal): string {
  switch (signal.unit) {
    case 'min':
      return safeMinutes(signal.value);
    case 'hours_month':
      return safeHours(signal.value);
    case 'share':
    case 'rate':
      return formatPercent(signal.value * 100);
  }
}

export function formatContext(volume: number, rate: number): string {
  return `${formatNumber(volume)} заявок/мес · ${formatNumber(rate)} ₽/ч`;
}

export function formatStep(step: Step): string {
  return `${step.name} (${step.step_id})`;
}

export function sharePercent(part: number, whole: number): number | null {
  return whole > 0 ? (part / whole) * 100 : null;
}

/** 1 → one, 2–4 → few, 5+ → many, with the usual Russian 11–14 exceptions. */
export function plural(n: number, one: string, few: string, many: string): string {
  const abs = Math.abs(n);
  const mod10 = abs % 10;
  const mod100 = abs % 100;
  if (mod10 === 1 && mod100 !== 11) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
  return many;
}

/** Numbers in text inputs use the Russian decimal comma. */
export const numberText = (v: number): string => String(v).replace('.', ',');

export const factorText = (v: number): string => `×${numberText(v)}`;

/** «в 2,5 раза быстрее» для множителя времени; пусто, если ускорения нет. */
export function speedupText(v: number): string {
  if (!(v > 0 && v < 1)) return '';
  const k = Math.round((1 / v) * 10) / 10;
  if (k < 1.1) return '';
  // «в 2,5 раза», но «в 5 раз»: дробное число всегда с «раза».
  const word = Number.isInteger(k) ? plural(k, 'раз', 'раза', 'раз') : 'раза';
  return `в ${numberText(k)} ${word} быстрее`;
}
