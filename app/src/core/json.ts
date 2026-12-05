// Разбор JSON с номером строки и столбца в ошибке.
import type { Issue } from './model';

export type ParsedJson = { ok: true; value: unknown } | { ok: false; error: Issue };

function lineColumnAt(text: string, position: number): { line: number; column: number } {
  let line = 1;
  let column = 1;
  for (let i = 0; i < position && i < text.length; i++) {
    if (text[i] === '\n') {
      line++;
      column = 1;
    } else {
      column++;
    }
  }
  return { line, column };
}

export function parseJson(text: string): ParsedJson {
  if (text.trim() === '') {
    return {
      ok: false,
      error: { severity: 'error', code: 'json.empty', message: 'Файл пустой: ожидался JSON.', path: '' },
    };
  }
  try {
    return { ok: true, value: JSON.parse(text) };
  } catch (e) {
    const raw = e instanceof Error ? e.message : String(e);
    const lc = /line (\d+) column (\d+)/.exec(raw);
    const pos = /position (\d+)/.exec(raw);
    const where = lc
      ? { line: Number(lc[1]), column: Number(lc[2]) }
      : pos
        ? lineColumnAt(text, Number(pos[1]))
        : undefined;
    const at = where ? `строка ${where.line}, столбец ${where.column}` : 'конец файла';
    return {
      ok: false,
      error: {
        severity: 'error',
        code: 'json.syntax',
        message: `Файл не является корректным JSON (${at}). Проверьте кавычки, запятые и скобки.`,
        path: '',
        ...where,
      },
    };
  }
}
