import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const ALLOWED_ROOTS = ['fixtures/Test data', 'fixtures/check-06-12', 'docs/source'];

type ManifestEntry = { hash: string; path: string };

function parseManifest(text: string): ManifestEntry[] {
  const entries: ManifestEntry[] = [];
  text.split(/\r?\n/).forEach((line, index) => {
    if (line.trim() === '' || line.startsWith('#')) return;
    const match = /^([0-9a-f]{64}) {2}(.+)$/.exec(line);
    if (!match) {
      throw new Error(`Строка ${index + 1} манифеста fixtures/organizers.sha256 имеет неверный формат: "${line}". Ожидается "<sha256>  <путь>".`);
    }
    entries.push({ hash: match[1], path: match[2] });
  });
  return entries;
}

function collectFiles(dir: string, out: string[] = []): string[] {
  if (!existsSync(dir)) return out;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) collectFiles(full, out);
    else if (entry.isFile()) out.push(full);
  }
  return out;
}

function sha256(file: string): string {
  return createHash('sha256').update(readFileSync(file)).digest('hex');
}

function checkManifest(entries: ManifestEntry[], root: string): string[] {
  const problems: string[] = [];
  const expected = new Set<string>();

  for (const entry of entries) {
    const rootDir = ALLOWED_ROOTS.find((allowed) => entry.path.startsWith(`${allowed}/`));
    const abs = resolve(root, entry.path);
    if (!rootDir || !abs.startsWith(resolve(root, rootDir) + sep)) {
      problems.push(`Путь "${entry.path}" не относится к разрешённым папкам источников (${ALLOWED_ROOTS.join(', ')}).`);
      continue;
    }
    expected.add(entry.path);

    if (!existsSync(abs)) {
      problems.push(`Файл из манифеста отсутствует (удалён или переименован): "${entry.path}". Материалы организаторов нельзя изменять.`);
      continue;
    }
    const actual = sha256(abs);
    if (actual !== entry.hash) {
      problems.push(`Хеш не совпадает: "${entry.path}"\n  ожидается: ${entry.hash}\n  фактически: ${actual}\nИсходные материалы организаторов нельзя редактировать.`);
    }
  }

  for (const allowed of ALLOWED_ROOTS) {
    for (const file of collectFiles(resolve(root, allowed))) {
      const rel = relative(root, file).split(sep).join('/');
      if (!expected.has(rel)) {
        problems.push(`Найден файл без контрольной суммы: "${rel}". Материалы организаторов нельзя добавлять или менять; новый пакет кладётся в отдельную папку.`);
      }
    }
  }

  return problems;
}

describe('целостность исходных материалов организаторов', () => {
  it('все файлы из fixtures/organizers.sha256 на месте и не изменены', () => {
    const manifestPath = join(repoRoot, 'fixtures', 'organizers.sha256');
    expect(existsSync(manifestPath), 'Нет файла fixtures/organizers.sha256').toBe(true);

    const entries = parseManifest(readFileSync(manifestPath, 'utf8'));
    const problems = checkManifest(entries, repoRoot);
    expect(problems, problems.join('\n\n')).toEqual([]);
  });

  it('проверка умеет падать: ловит неверный хеш и лишний файл', () => {
    const tempRoot = mkdtempSync(join(tmpdir(), 'organizers-integrity-'));
    try {
      const dataDir = join(tempRoot, 'fixtures', 'Test data');
      mkdirSync(dataDir, { recursive: true });
      writeFileSync(join(dataDir, 'a.txt'), 'a');
      writeFileSync(join(dataDir, 'extra.txt'), 'b');

      const problems = checkManifest([{ hash: '0'.repeat(64), path: 'fixtures/Test data/a.txt' }], tempRoot);
      expect(problems.some((p) => p.includes('Хеш не совпадает') && p.includes('fixtures/Test data/a.txt'))).toBe(true);
      expect(problems.some((p) => p.includes('без контрольной суммы') && p.includes('fixtures/Test data/extra.txt'))).toBe(true);
    } finally {
      rmSync(tempRoot, { recursive: true, force: true });
    }
  });
});
