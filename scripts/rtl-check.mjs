import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const scriptDir = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(scriptDir, '..');

/**
 * Approved physical-only cases from ADR-0008. Every entry names the file,
 * the declaration shape and (where relevant) the selector, plus why the
 * physical form is required. New physical direction declarations fail the
 * guard unless they are deliberately added here with a reason.
 */
export const RTL_ALLOWLIST = [
  {
    file: 'src/components/layout/Titlebar.vue',
    property: /^padding-(left|right)$/,
    selector: /\.(title-bar--controls-(left|right)|title-bar--with-sidebar|window-button-container)/,
    reason: 'platform chrome reserves the physical window-control strip'
  },
  {
    file: 'src/components/layout/Titlebar.vue',
    property: /^(left|right)$/,
    selector: /\.window-button-container/,
    reason: 'window controls are pinned to the physical platform edge'
  },
  {
    file: 'src/components/layout/Sidebar.vue',
    property: /^padding-(left|right)$/,
    selector: /\.logo-container/,
    reason: 'platform chrome reserves the physical window-control strip'
  },
  {
    file: 'src/components/views/AuthView.vue',
    property: /^left$/,
    value: /^50%$/,
    selector: /^\.shield$/,
    reason: 'centred decorative shield paired with translate(-50%, -50%); direction-independent'
  },
  {
    file: 'src/components/views/LoginView.vue',
    property: /^(-webkit-)?mask-image$/,
    value: /\bto\s+(left|right)\b/,
    selector: /\.user-list-wrapper$/,
    reason: 'scroll fade gradient reversed in the explicit [dir="rtl"] layer'
  }
];

/** Strip CSS comments without touching strings, preserving line count. */
function stripCssComments(source) {
  let output = '';
  let index = 0;
  while (index < source.length) {
    const character = source[index];
    if (character === '"' || character === "'") {
      const quote = character;
      let cursor = index + 1;
      while (cursor < source.length) {
        if (source[cursor] === '\\') {
          cursor += 2;
          continue;
        }
        if (source[cursor] === quote) {
          cursor += 1;
          break;
        }
        cursor += 1;
      }
      output += source.slice(index, cursor);
      index = cursor;
      continue;
    }
    if (character === '/' && source[index + 1] === '*') {
      const end = source.indexOf('*/', index + 2);
      const stop = end === -1 ? source.length : end + 2;
      const newlines = source.slice(index, stop).match(/\n/g);
      output += '\n'.repeat(newlines ? newlines.length : 0);
      index = stop;
      continue;
    }
    output += character;
    index += 1;
  }
  return output;
}

/**
 * Parse CSS declarations, tracking the direct rule prelude and ancestor
 * at-rules/rules so nested CSS and `@supports` guards are checked too.
 */
export function parseCss(source) {
  const cleaned = stripCssComments(source);
  const declarations = [];
  const stack = [];
  const frames = [];
  let buffer = '';
  let bufferLine = 1;
  let line = 1;
  let index = 0;

  function recordStatement(text, startLine) {
    const trimmed = text.trim();
    if (!trimmed || trimmed.startsWith('@')) return;
    const colon = trimmed.indexOf(':');
    if (colon === -1) return;
    const property = trimmed.slice(0, colon).trim();
    const value = trimmed.slice(colon + 1).trim().replace(/\s+/g, ' ');
    if (!property) return;

    const rules = stack.filter((entry) => entry.kind === 'rule');
    const nearestRule = rules[rules.length - 1] ?? null;
    const declaration = {
      property,
      value,
      raw: trimmed,
      line: startLine,
      selector: nearestRule ? nearestRule.prelude.replace(/\s+/g, ' ').trim() : '(root)',
      ancestors: stack.map((entry) => entry.prelude)
    };
    declarations.push(declaration);
    const current = stack[stack.length - 1] ?? null;
    if (current) current.declarations.push(declaration);
  }

  while (index < cleaned.length) {
    const character = cleaned[index];

    if (character === '"' || character === "'") {
      const quote = character;
      let cursor = index + 1;
      while (cursor < cleaned.length) {
        if (cleaned[cursor] === '\\') {
          cursor += 2;
          continue;
        }
        if (cleaned[cursor] === quote) {
          cursor += 1;
          break;
        }
        cursor += 1;
      }
      if (!buffer) bufferLine = line;
      buffer += cleaned.slice(index, cursor);
      line += (cleaned.slice(index, cursor).match(/\n/g) ?? []).length;
      index = cursor;
      continue;
    }

    if (character === '{') {
      const prelude = buffer.trim();
      const isAtRule = prelude.startsWith('@');
      const frame = {
        kind: isAtRule ? 'at' : 'rule',
        prelude,
        declarations: []
      };
      stack.push(frame);
      frames.push(frame);
      buffer = '';
      index += 1;
      continue;
    }

    if (character === '}') {
      recordStatement(buffer, bufferLine);
      buffer = '';
      stack.pop();
      index += 1;
      continue;
    }

    if (character === ';') {
      recordStatement(buffer, bufferLine);
      buffer = '';
      index += 1;
      continue;
    }

    if (!buffer.trim() && !/\s/.test(character)) {
      bufferLine = line;
    }
    if (character === '\n') line += 1;
    buffer += character;
    index += 1;
  }
  recordStatement(buffer, bufferLine);
  return { declarations, frames };
}

const PHYSICAL_SIDE_PROPERTY =
  /^(?:margin|padding|border|scroll-margin|scroll-padding|inset)-(?:left|right)(?:-|$)/;
const PHYSICAL_CORNER_RADIUS =
  /^(?:border-(?:top|bottom)-(?:left|right)-radius|border-(?:left|right)-(?:top|bottom)-radius|border-radius-(?:top|bottom)-(?:left|right))$/;
const GRADIENT_PROPERTY =
  /^(?:background|background-image|background-position|background-position-x|-webkit-mask-image|mask-image|border-image-source)$/;
const PHYSICAL_GRADIENT = /\b(?:to|at)\s+(?:left|right)\b|\b(?:left|right)\s+(?:top|bottom|center)\b/;

function describePhysicalDeclaration(property, value) {
  const lowerProperty = property.toLowerCase();
  const lowerValue = value
    .toLowerCase()
    .replace(/\s*!important\s*$/, '')
    .trim();

  if (PHYSICAL_SIDE_PROPERTY.test(lowerProperty)) {
    return `physical directional property ${property}`;
  }
  if (PHYSICAL_CORNER_RADIUS.test(lowerProperty)) {
    return `physical corner radius ${property}`;
  }
  if (lowerProperty === 'left' || lowerProperty === 'right') {
    return `physical positioning property ${property}`;
  }
  if (
    (lowerProperty === 'text-align' || lowerProperty === 'text-align-last') &&
    /^(?:left|right)$/.test(lowerValue)
  ) {
    return `physical text alignment text-align: ${value}`;
  }
  if ((lowerProperty === 'float' || lowerProperty === 'clear') && /^(?:left|right)$/.test(lowerValue)) {
    return `physical ${lowerProperty}: ${value}`;
  }
  if (lowerProperty === 'inset') {
    const tokens = lowerValue.split(/\s+/).filter(Boolean);
    if (tokens.length > 1 || /^auto$/.test(tokens[0] ?? '')) {
      return `physical inset shorthand inset: ${value}`;
    }
  }
  if (
    (lowerProperty === 'background-position' || lowerProperty === 'background-position-x') &&
    /^(?:left|right)(?:\s|$)/.test(lowerValue)
  ) {
    return `physical position in ${property}: ${value}`;
  }
  if (GRADIENT_PROPERTY.test(lowerProperty) && PHYSICAL_GRADIENT.test(lowerValue)) {
    return `physical direction in ${property}: ${value}`;
  }
  return null;
}

function allowlistEntryFor(declaration, filePath) {
  return RTL_ALLOWLIST.find(
    (entry) =>
      entry.file === filePath &&
      entry.property.test(declaration.property) &&
      (!entry.value || entry.value.test(declaration.value)) &&
      (!entry.selector || entry.selector.test(declaration.selector))
  );
}

function walkStyles(root) {
  const src = join(root, 'src');
  if (!existsSync(src)) return [];
  const files = [];
  const stack = [src];
  while (stack.length > 0) {
    const current = stack.pop();
    for (const entry of readdirSync(current, { withFileTypes: true })) {
      const full = join(current, entry.name);
      if (entry.isDirectory()) {
        stack.push(full);
      } else if (entry.name.endsWith('.css') || entry.name.endsWith('.vue')) {
        files.push(full);
      }
    }
  }
  return files.sort();
}

function normalisePath(root, fullPath) {
  return relative(root, fullPath).split(sep).join('/');
}

export function checkRtl(root = repoRoot) {
  const resolvedRoot = resolve(root);
  const failures = [];
  let declarationsChecked = 0;
  let allowlisted = 0;
  let filesChecked = 0;

  const files = walkStyles(resolvedRoot);
  for (const fullPath of files) {
    filesChecked += 1;
    const text = readFileSync(fullPath, 'utf8');
    const fileLabel = normalisePath(resolvedRoot, fullPath);

    if (fullPath.endsWith('.css')) {
      const cleaned = stripCssComments(text);
      if (/:dir\s*\(/i.test(cleaned)) {
        failures.push(`${fileLabel}: uses :dir(), which is outside the support floor; use [dir="rtl"]`);
      }
      const parsed = parseCss(text);
      for (const declaration of parsed.declarations) {
        declarationsChecked += 1;
        const violation = describePhysicalDeclaration(declaration.property, declaration.value);
        if (!violation) continue;
        if (allowlistEntryFor(declaration, fileLabel)) {
          allowlisted += 1;
          continue;
        }
        failures.push(
          `${fileLabel}:${declaration.line}: ${declaration.selector} { ${declaration.property}: ${declaration.value} } - ${violation}; use a logical property or add an approved physical-only case`
        );
      }
      continue;
    }

    let styleIndex = 0;
    for (const match of text.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)) {
      styleIndex += 1;
      const css = match[1];
      const styleLabel = `${fileLabel}#style-${styleIndex}`;
      const cleaned = stripCssComments(css);
      const styleStartLine = text.slice(0, match.index ?? 0).split('\n').length;
      if (/:dir\s*\(/i.test(cleaned)) {
        failures.push(`${styleLabel}: uses :dir(), which is outside the support floor; use [dir="rtl"]`);
      }
      const parsed = parseCss(css);
      for (const declaration of parsed.declarations) {
        declarationsChecked += 1;
        const violation = describePhysicalDeclaration(declaration.property, declaration.value);
        if (!violation) continue;
        if (allowlistEntryFor(declaration, fileLabel)) {
          allowlisted += 1;
          continue;
        }
        failures.push(
          `${styleLabel}:${styleStartLine + declaration.line - 1}: ${declaration.selector} { ${declaration.property}: ${declaration.value} } - ${violation}; use a logical property or add an approved physical-only case`
        );
      }
    }
  }

  return { failures, declarationsChecked, allowlisted, filesChecked };
}

function parseCliArgs(argv) {
  let root = repoRoot;
  for (let index = 0; index < argv.length; index += 1) {
    if (argv[index] === '--root' && argv[index + 1]) {
      root = resolve(argv[++index]);
    }
  }
  return { root };
}

function isDirectRun() {
  if (!process.argv[1]) return false;
  return pathToFileURL(resolve(process.argv[1])).href === import.meta.url;
}

if (isDirectRun()) {
  const { root } = parseCliArgs(process.argv.slice(2));
  const { failures, declarationsChecked, allowlisted, filesChecked } = checkRtl(root);
  if (failures.length > 0) {
    for (const failure of failures) {
      console.error(`rtl-check: FAIL: ${failure}`);
    }
    process.exitCode = 1;
  } else {
    console.log(
      `rtl-check: ok (${filesChecked} file(s), ${declarationsChecked} declaration(s), ${allowlisted} approved physical-only case(s))`
    );
  }
}
