import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import ts from 'typescript';
import { parse } from '@vue/compiler-dom';

const scriptDir = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(scriptDir, '..');

/**
 * Source files that are deliberately exempt from the copy audit. Everything
 * else under src/ must take user-facing text from descriptors.
 */
export const COPY_AUDIT_EXEMPT_FILES = new Map([
  [
    'src/seed.ts',
    'demo fixture content stays untranslated (docs/i18n/plan.md section 6)'
  ],
  [
    'src/support-gate.ts',
    'static English Linux unsupported screen rendered before Vue mounts (#160, plan section 10)'
  ],
  [
    'src/i18n/errors.ts',
    'typed error message descriptors are the source of truth for error copy'
  ]
]);

export const COPY_AUDIT_EXEMPT_PREFIXES = [
  ['src/i18n/messages/', 'typed message descriptors are the source of truth for copy'],
  ['src/i18n/locales/', 'generated catalogues are data, not source code']
];

/**
 * Text-bearing static attributes. Technical ARIA attributes (state, ids and
 * references) are intentionally not listed.
 */
export const COPY_TEXT_ATTRIBUTES = new Set([
  'alt',
  'aria-description',
  'aria-label',
  'aria-placeholder',
  'aria-roledescription',
  'aria-valuetext',
  'hint',
  'label',
  'placeholder',
  'title'
]);

/**
 * Single-token identifiers, keyboard keys, event names and brand/component
 * names that appear as literals in code and are not user-facing copy.
 */
export const TECHNICAL_LITERALS = new Set([
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'ArrowUp',
  'End',
  'Enter',
  'Escape',
  'Home',
  'IntlText',
  'Lockr',
  'Mastercard',
  'PageDown',
  'PageUp',
  'Shift',
  'Space',
  'Tab',
  'Visa'
]);

const STRINGIFY_ERROR_RE = /\bString\s*\(\s*(?:e|err|error)\s*\)/;
const HAS_LETTER_RE = /\p{L}/u;

function walkFiles(directory, extension) {
  if (!existsSync(directory)) return [];
  const files = [];
  const stack = [directory];
  while (stack.length > 0) {
    const current = stack.pop();
    for (const entry of readdirSync(current, { withFileTypes: true })) {
      const full = join(current, entry.name);
      if (entry.isDirectory()) {
        if (entry.name === 'locales') continue;
        stack.push(full);
      } else if (!extension || entry.name.endsWith(extension)) {
        files.push(full);
      }
    }
  }
  return files.sort();
}

function normalisePath(root, fullPath) {
  return relative(root, fullPath).split(sep).join('/');
}

function isExempt(relativePath) {
  if (COPY_AUDIT_EXEMPT_FILES.has(relativePath)) return true;
  return COPY_AUDIT_EXEMPT_PREFIXES.some(([prefix]) => relativePath.startsWith(prefix));
}

/**
 * Whether a literal reads like user-facing copy rather than an identifier,
 * path, CSS value or command name.
 */
export function looksLikeCopy(raw) {
  const value = String(raw ?? '').replace(/\s+/g, ' ').trim();
  if (value.length < 2) return false;
  if (!/\p{L}/u.test(value)) return false;
  if (TECHNICAL_LITERALS.has(value)) return false;

  // Paths, selectors, CSS custom properties, hex colours and URLs.
  if (/^(?:\.{0,2}\/|\/|var\(--|--[a-z])/.test(value)) return false;
  if (/^#[0-9a-fA-F]{3,8}$/.test(value)) return false;
  if (/^[a-z][a-z0-9+.-]*:\/\//.test(value)) return false;

  // Two or more words of letters is prose.
  if (/\p{L}{2,}[^\p{L}\n]*\s+\S*\p{L}{2,}/u.test(value)) return true;

  // A capitalised single word or an all-caps word is a probable UI label.
  if (/^[A-Z][a-z]+$/.test(value)) return true;
  if (/^[A-Z]{2,}$/.test(value)) return true;

  // Non-ASCII prose (for example a hardcoded Arabic label).
  if (/[^\x00-\x7F]/.test(value) && /[\p{L}]{2,}/u.test(value)) {
    return !/^[•·…]+$/u.test(value);
  }
  return false;
}

function lineAt(text, index) {
  return text.slice(0, index).split(/\r?\n/).length;
}

function isDeveloperMessage(node, sourceFile) {
  let current = node.parent;
  while (current) {
    if (ts.isNewExpression(current)) {
      const callee = current.expression.getText(sourceFile);
      if (/Error$/.test(callee)) return true;
    }
    if (ts.isCallExpression(current)) {
      const callee = current.expression;
      if (
        ts.isPropertyAccessExpression(callee) &&
        ts.isIdentifier(callee.expression) &&
        callee.expression.text === 'console'
      ) {
        return true;
      }
    }
    current = current.parent;
  }
  return false;
}

function scanScript(sourceFile, relativePath, baseLine, failures) {
  const visit = (node) => {
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) return;
    if (ts.isTypeNode?.(node)) return;

    const report = (line, label) => {
      failures.push(`${relativePath}:${baseLine + line}: ${label}`);
    };

    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
      if (!isDeveloperMessage(node, sourceFile) && looksLikeCopy(node.text)) {
        const { line } = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile));
        report(line, `hardcoded user-facing copy ${JSON.stringify(node.text)}`);
      }
    } else if (ts.isTemplateExpression(node)) {
      const staticText = [
        node.head.text,
        ...node.templateSpans.map((span) => span.literal.text)
      ].join(' ');
      if (!isDeveloperMessage(node, sourceFile) && looksLikeCopy(staticText)) {
        const { line } = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile));
        report(line, `hardcoded user-facing copy in template ${JSON.stringify(node.getText(sourceFile))}`);
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
}

function scanTemplateAst(node, relativePath, failures) {
  const visit = (current) => {
    if (!current) return;

    if (current.type === 2) {
      const text = String(current.content ?? '').trim();
      if (HAS_LETTER_RE.test(text)) {
        failures.push(`${relativePath}: hardcoded static template text ${JSON.stringify(text)}`);
      }
    }

    if (current.type === 1 && Array.isArray(current.props)) {
      for (const prop of current.props) {
        if (prop.type === 6) {
          const name = String(prop.name);
          const value = String(prop.value?.content ?? '').trim();
          if (
            value &&
            COPY_TEXT_ATTRIBUTES.has(name) &&
            HAS_LETTER_RE.test(value)
          ) {
            failures.push(
              `${relativePath}: hardcoded ${name} attribute ${JSON.stringify(value)}`
            );
          }
        }
      }
    }

    const expressions = [];
    if (current.type === 5 && current.content?.content) {
      expressions.push(current.content.content);
    }
    if (current.type === 1 && Array.isArray(current.props)) {
      for (const prop of current.props) {
        if (prop.type === 7 && typeof prop.exp?.content === 'string') {
          expressions.push(prop.exp.content);
        }
      }
    }
    for (const expression of expressions) {
      const sourceFile = ts.createSourceFile(
        'template-expression.ts',
        `(${expression})`,
        ts.ScriptTarget.Latest,
        true,
        ts.ScriptKind.TS
      );
      const visitExpression = (node) => {
        if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
          if (looksLikeCopy(node.text)) {
            failures.push(
              `${relativePath}: hardcoded user-facing copy in template expression ${JSON.stringify(node.text)}`
            );
          }
        } else if (ts.isTemplateExpression(node)) {
          const staticText = [
            node.head.text,
            ...node.templateSpans.map((span) => span.literal.text)
          ].join(' ');
          if (looksLikeCopy(staticText)) {
            failures.push(
              `${relativePath}: hardcoded user-facing copy in template expression ${JSON.stringify(node.getText(sourceFile))}`
            );
          }
        }
        ts.forEachChild(node, visitExpression);
      };
      visitExpression(sourceFile);
    }

    if (Array.isArray(current.children)) {
      for (const child of current.children) visit(child);
    }
    if (Array.isArray(current.branches)) {
      for (const branch of current.branches) visit(branch);
    }
  };
  visit(node);
}

function scanVueTemplate(source, relativePath, failures) {
  const start = source.indexOf('<template>');
  const end = source.lastIndexOf('</template>');
  if (start === -1 || end === -1 || end < start) return;
  const template = source.slice(start + '<template>'.length, end);
  let ast;
  try {
    ast = parse(template, { comments: false });
  } catch (error) {
    failures.push(`${relativePath}: could not parse template (${error.message})`);
    return;
  }
  scanTemplateAst(ast, relativePath, failures);
}

/**
 * Audit src/ for hardcoded user-facing copy, hardcoded text attributes and
 * String(error) stringification. Returns failure descriptions plus counts for
 * evidence.
 */
export function auditCopy(root = repoRoot) {
  const resolvedRoot = resolve(root);
  const failures = [];
  const tsFiles = walkFiles(join(resolvedRoot, 'src'), '.ts');
  const vueFiles = walkFiles(join(resolvedRoot, 'src'), '.vue');
  let filesChecked = 0;
  let exemptFiles = 0;

  for (const fullPath of [...tsFiles, ...vueFiles].sort()) {
    const relativePath = normalisePath(resolvedRoot, fullPath);
    if (isExempt(relativePath)) {
      exemptFiles += 1;
      continue;
    }
    filesChecked += 1;
    const text = readFileSync(fullPath, 'utf8');

    const lines = text.split(/\r?\n/);
    for (let index = 0; index < lines.length; index += 1) {
      const line = lines[index];
      const trimmed = line.trim();
      if (
        trimmed.startsWith('//') ||
        trimmed.startsWith('*') ||
        trimmed.startsWith('/*')
      ) {
        continue;
      }
      if (STRINGIFY_ERROR_RE.test(line)) {
        failures.push(
          `${relativePath}:${index + 1}: String(error) stringification is forbidden; use parseAppError/tError`
        );
      }
    }

    if (fullPath.endsWith('.vue')) {
      scanVueTemplate(text, relativePath, failures);
      for (const match of text.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)) {
        const openEnd = match[0].indexOf('>') + 1;
        const contentStart = (match.index ?? 0) + openEnd;
        const baseLine = lineAt(text, contentStart) - 1;
        const sourceFile = ts.createSourceFile(
          `${relativePath}.ts`,
          match[1],
          ts.ScriptTarget.Latest,
          true,
          ts.ScriptKind.TS
        );
        scanScript(sourceFile, relativePath, baseLine, failures);
      }
    } else {
      const sourceFile = ts.createSourceFile(
        relativePath,
        text,
        ts.ScriptTarget.Latest,
        true,
        ts.ScriptKind.TS
      );
      scanScript(sourceFile, relativePath, 0, failures);
    }
  }

  return {
    failures,
    filesChecked,
    exemptFiles,
    templatesChecked: vueFiles.length,
    parameterisedCheck:
      'template static text, static text attributes, template expressions, script literals, String(e)'
  };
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
  const { failures, filesChecked, exemptFiles, templatesChecked } = auditCopy(root);
  if (failures.length > 0) {
    for (const failure of failures) {
      console.error(`i18n-copy-audit: FAIL: ${failure}`);
    }
    process.exitCode = 1;
  } else {
    console.log(
      `i18n-copy-audit: ok (${filesChecked} file(s), ${templatesChecked} SFC template(s) checked; ${exemptFiles} documented exempt file(s))`
    );
  }
}
