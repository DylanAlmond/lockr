import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

export function pathOf(relPath) {
  return join(root, relPath);
}

export function exists(relPath) {
  return existsSync(pathOf(relPath));
}

export function readText(relPath) {
  return readFileSync(pathOf(relPath), 'utf8');
}

export function readJson(relPath) {
  return JSON.parse(readText(relPath));
}

/**
 * Walk a directory and return every file whose name ends with one of the
 * supplied extensions. Pass [''] to include every file.
 */
export function walk(relDir, extensions = ['.ts', '.vue', '.js']) {
  const dir = pathOf(relDir);
  if (!existsSync(dir)) return [];

  const files = [];
  const stack = [dir];

  while (stack.length > 0) {
    const current = stack.pop();
    for (const entry of readdirSync(current, { withFileTypes: true })) {
      const full = join(current, entry.name);
      if (entry.isDirectory()) {
        stack.push(full);
      } else if (extensions.some((extension) => entry.name.endsWith(extension))) {
        files.push({
          path: relative(root, full).split(sep).join('/'),
          text: readFileSync(full, 'utf8')
        });
      }
    }
  }

  return files.sort((a, b) => a.path.localeCompare(b.path));
}

export function linesOf(text) {
  return text.split(/\r?\n/);
}

export function isCommentLine(line) {
  const trimmed = line.trim();
  return (
    trimmed.startsWith('//') ||
    trimmed.startsWith('*') ||
    trimmed.startsWith('/*') ||
    trimmed.startsWith('<!--')
  );
}

/**
 * Return every line in the supplied sources that matches the pattern.
 */
export function matchesInSources(sources, pattern, { skipComments = true } = {}) {
  const regex = pattern instanceof RegExp ? pattern : new RegExp(pattern, 'g');
  const hits = [];

  for (const source of sources) {
    linesOf(source.text).forEach((line, index) => {
      if (skipComments && isCommentLine(line)) return;
      regex.lastIndex = 0;
      if (regex.test(line)) {
        hits.push({ path: source.path, line: index + 1, text: line.trim() });
      }
    });
  }

  return hits;
}

export function assert(condition, message) {
  if (!condition) throw new Error(message);
}

export function assertNoHits(hits, label, limit = 5) {
  assert(
    hits.length === 0,
    `${label}: ${hits.length} hit(s)\n` +
      hits
        .slice(0, limit)
        .map((hit) => `  ${hit.path}:${hit.line}: ${hit.text}`)
        .join('\n')
  );
}

export function makeCheck({ id, finding, owner, status = 'active', run }) {
  return { id, finding, owner, status, run };
}
