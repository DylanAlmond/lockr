import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import ts from 'typescript';
import { parse, TYPE } from '@formatjs/icu-messageformat-parser';

const scriptDir = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(scriptDir, '..');

const PSEUDO_TAG = 'en-XA';
const SOURCE_TAG = 'en-GB';
const VALID_STATUSES = new Set(['source', 'reviewed', 'beta', 'draft']);
const VALID_DIRS = new Set(['ltr', 'rtl']);
const SELECTABLE_STATUSES = new Set(['source', 'reviewed', 'beta']);
const ALLOWED_TAGS = new Set(['strong', 'b', 'bdi', 'em', 'code']);
const CRITICAL_PREFIXES = [
  'error.auth.',
  'error.validation.',
  'modal.delete',
  'action.copy',
  'action.reveal'
];

function walkFiles(directory, extension) {
  if (!existsSync(directory)) return [];
  const files = [];
  const stack = [directory];
  while (stack.length > 0) {
    const current = stack.pop();
    for (const entry of readdirSync(current, { withFileTypes: true })) {
      const full = join(current, entry.name);
      if (entry.isDirectory()) {
        stack.push(full);
      } else if (!extension || entry.name.endsWith(extension)) {
        files.push(full);
      }
    }
  }
  return files.sort();
}

function parseSource(filePath) {
  const text = readFileSync(filePath, 'utf8');
  return ts.createSourceFile(
    filePath,
    text,
    ts.ScriptTarget.Latest,
    true,
    filePath.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS
  );
}

function propertyName(name) {
  if (ts.isIdentifier(name) || ts.isStringLiteral(name) || ts.isNumericLiteral(name)) {
    return name.text;
  }
  return undefined;
}

function stringProperty(node, name) {
  for (const property of node.properties) {
    if (
      ts.isPropertyAssignment(property) &&
      propertyName(property.name) === name
    ) {
      if (ts.isStringLiteralLike(property.initializer)) {
        return property.initializer.text;
      }
    }
  }
  return undefined;
}

function hasProperty(node, name) {
  return node.properties.some(
    (property) => ts.isPropertyAssignment(property) && propertyName(property.name) === name
  );
}

function arrayProperty(node, name) {
  for (const property of node.properties) {
    if (!ts.isPropertyAssignment(property) || propertyName(property.name) !== name) {
      continue;
    }
    if (!ts.isArrayLiteralExpression(property.initializer)) return undefined;
    const values = [];
    for (const element of property.initializer.elements) {
      if (!ts.isStringLiteralLike(element)) return undefined;
      values.push(element.text);
    }
    return values;
  }
  return undefined;
}

function unwrapExpression(expression) {
  let current = expression;
  while (
    current &&
    (ts.isSatisfiesExpression?.(current) ||
      ts.isAsExpression(current) ||
      ts.isParenthesizedExpression(current))
  ) {
    current = current.expression;
  }
  return current;
}

function parseRegistry(root, failures) {
  const path = join(root, 'src/i18n/locales.ts');
  if (!existsSync(path)) {
    failures.push('registry src/i18n/locales.ts is missing');
    return [];
  }
  const source = parseSource(path);
  const entries = [];
  const seen = new Set();
  const visit = (node) => {
    if (ts.isObjectLiteralExpression(node)) {
      const tag = stringProperty(node, 'tag');
      const dir = stringProperty(node, 'dir');
      const status = stringProperty(node, 'status');
      if (tag !== undefined && dir !== undefined && status !== undefined) {
        const reviewedBy = arrayProperty(node, 'reviewedBy');
        const reviewedAt = stringProperty(node, 'reviewedAt');
        entries.push({ tag, dir, status, reviewedBy, reviewedAt });
        return;
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(source);

  for (const entry of entries) {
    if (seen.has(entry.tag)) {
      failures.push(`registry has duplicate locale tag ${entry.tag}`);
    }
    seen.add(entry.tag);

    try {
      const canonical = Intl.getCanonicalLocales(entry.tag);
      if (canonical.length !== 1 || canonical[0] !== entry.tag) {
        failures.push(
          `registry tag ${entry.tag} is not canonical BCP-47 (expected ${canonical[0] ?? '?'})`
        );
      }
    } catch {
      failures.push(`registry tag ${entry.tag} is not valid BCP-47`);
    }
    if (!VALID_DIRS.has(entry.dir)) {
      failures.push(`registry ${entry.tag} has invalid dir ${entry.dir}`);
    }
    if (!VALID_STATUSES.has(entry.status)) {
      failures.push(`registry ${entry.tag} has invalid status ${entry.status}`);
    }
    if (entry.status === 'source' && entry.tag !== SOURCE_TAG) {
      failures.push(`only ${SOURCE_TAG} may have status source (found ${entry.tag})`);
    }
    if (entry.status === 'reviewed') {
      if (!entry.reviewedBy || entry.reviewedBy.length === 0) {
        failures.push(`reviewed locale ${entry.tag} is missing reviewedBy`);
      }
      if (!entry.reviewedAt) {
        failures.push(`reviewed locale ${entry.tag} is missing reviewedAt`);
      }
    } else {
      if (entry.reviewedBy !== undefined || entry.reviewedAt !== undefined) {
        failures.push(
          `locale ${entry.tag} has review fields but status is ${entry.status}`
        );
      }
    }
  }

  const sourceEntry = entries.find((entry) => entry.tag === SOURCE_TAG);
  if (!sourceEntry) {
    failures.push(`registry is missing source locale ${SOURCE_TAG}`);
  } else if (sourceEntry.status !== 'source') {
    failures.push(`${SOURCE_TAG} must have status source`);
  }
  return entries;
}

function collectDescriptorsFromFile(path, descriptors, failures) {
  const source = parseSource(path);
  const visit = (node) => {
    if (ts.isObjectLiteralExpression(node)) {
      const id = stringProperty(node, 'id');
      const hasDefault = hasProperty(node, 'defaultMessage');
      if (id !== undefined && hasDefault) {
        const defaultMessage = stringProperty(node, 'defaultMessage');
        const description = stringProperty(node, 'description');
        if (defaultMessage === undefined) {
          failures.push(`${relative(repoRoot, path)}: descriptor ${id} has a non-literal defaultMessage`);
        }
        if (description === undefined) {
          failures.push(`${relative(repoRoot, path)}: descriptor ${id} is missing a literal description`);
        } else if (descriptors.has(id)) {
          failures.push(`duplicate descriptor id ${id}`);
        } else {
          descriptors.set(id, { defaultMessage, description });
        }
        return;
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
}

function collectDescriptors(root, failures) {
  const descriptors = new Map();
  const files = [
    ...walkFiles(join(root, 'src/i18n/messages'), '.ts'),
    join(root, 'src/i18n/errors.ts')
  ].filter((path) => existsSync(path));
  for (const path of files) {
    collectDescriptorsFromFile(path, descriptors, failures);
  }
  return descriptors;
}

function collectErrorCodeTypes(path, failures) {
  const source = parseSource(path);
  const codes = [];
  let found = false;
  const visit = (node) => {
    if (ts.isTypeAliasDeclaration(node) && node.name.text === 'ErrorCode') {
      found = true;
      const addType = (typeNode) => {
        if (ts.isLiteralTypeNode(typeNode) && ts.isStringLiteral(typeNode.literal)) {
          codes.push(typeNode.literal.text);
        } else if (ts.isUnionTypeNode(typeNode)) {
          for (const member of typeNode.types) addType(member);
        }
      };
      addType(node.type);
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  if (!found) {
    failures.push('src/types/errors.ts does not declare an ErrorCode union');
    return null;
  }
  return codes;
}

function collectErrorMessageKeys(path) {
  const source = parseSource(path);
  let keys = null;
  let found = false;
  const visit = (node) => {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.name.text === 'ERROR_MESSAGES') {
      found = true;
      let initializer = unwrapExpression(node.initializer);
      // `ERROR_MESSAGES = defineMessages({ ... })`: inspect the descriptor map.
      if (initializer && ts.isCallExpression(initializer) && initializer.arguments.length === 1) {
        initializer = unwrapExpression(initializer.arguments[0]);
      }
      if (initializer && ts.isObjectLiteralExpression(initializer)) {
        keys = [];
        for (const property of initializer.properties) {
          if (ts.isPropertyAssignment(property) || ts.isShorthandPropertyAssignment(property) || ts.isMethodDeclaration(property)) {
            const name = propertyName(property.name);
            if (name !== undefined) keys.push(name);
          }
        }
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return { found, keys };
}

function checkErrorCoverage(root, descriptors, sourceMessages, failures, notes) {
  const errorsPath = join(root, 'src/i18n/errors.ts');
  const typesPath = join(root, 'src/types/errors.ts');
  if (!existsSync(errorsPath) && !existsSync(typesPath)) {
    notes.push('error contract files not present yet; skipping ERROR_MESSAGES coverage');
    return;
  }
  if (!existsSync(errorsPath) || !existsSync(typesPath)) {
    failures.push(
      'ERROR_MESSAGES coverage requires both src/i18n/errors.ts and src/types/errors.ts'
    );
    return;
  }
  const codes = collectErrorCodeTypes(typesPath, failures);
  if (!codes) return;

  const { found, keys } = collectErrorMessageKeys(errorsPath);
  if (!found) {
    failures.push('src/i18n/errors.ts does not export ERROR_MESSAGES');
  }

  for (const code of codes) {
    const id = `error.${code}`;
    if (!descriptors.has(id)) {
      failures.push(`ERROR_MESSAGES coverage: no descriptor with id ${id}`);
    }
    if (!Object.hasOwn(sourceMessages, id)) {
      failures.push(`ERROR_MESSAGES coverage: en-GB catalogue is missing ${id}`);
    }
    if (keys && !keys.includes(code) && !keys.includes(id)) {
      failures.push(`ERROR_MESSAGES is missing an entry for ${code}`);
    }
  }
}

function getRegistries(localeTag) {
  try {
    return new Intl.PluralRules(localeTag).resolvedOptions().pluralCategories;
  } catch {
    return ['other'];
  }
}

function checkImmutableLocale(inner) {
  const state = { arguments: [], tags: [] };
  const visitNodes = (nodes) => {
    for (const node of nodes) {
      switch (node.type) {
        case TYPE.argument:
        case TYPE.number:
        case TYPE.date:
        case TYPE.time:
          state.arguments.push([node.value, TYPE[node.type]]);
          break;
        case TYPE.select:
          state.arguments.push([node.value, 'select']);
          if (!Object.hasOwn(node.options, 'other')) {
            inner.errors.push(`select {${node.value}} is missing the required other branch`);
          }
          for (const option of Object.values(node.options)) visitNodes(option.value);
          break;
        case TYPE.plural: {
          const ordinal = node.pluralType === 'ordinal';
          state.arguments.push([node.value, ordinal ? 'selectordinal' : 'plural']);
          if (!Object.hasOwn(node.options, 'other')) {
            inner.errors.push(`plural {${node.value}} is missing the required other branch`);
          }
          const required = ordinal
            ? (() => {
                try {
                  return new Intl.PluralRules(inner.localeTag, { type: 'ordinal' }).resolvedOptions().pluralCategories;
                } catch {
                  return ['other'];
                }
              })()
            : getRegistries(inner.localeTag);
          const missing = required.filter((category) => !Object.hasOwn(node.options, category));
          if (missing.length > 0) {
            inner.errors.push(
              `plural {${node.value}} is missing categories for ${inner.localeTag}: ${missing.join(', ')}`
            );
          }
          for (const option of Object.values(node.options)) visitNodes(option.value);
          break;
        }
        case TYPE.tag:
          state.tags.push(node.value);
          if (!ALLOWED_TAGS.has(node.value)) {
            inner.errors.push(`tag <${node.value}> is not in the allowlist`);
          }
          visitNodes(node.children);
          break;
        default:
          break;
      }
    }
  };
  visitNodes(inner.ast);
  return {
    arguments: [...new Map(state.arguments.map((entry) => [JSON.stringify(entry), entry])).values()].sort(),
    tags: [...new Set(state.tags)].sort()
  };
}

function analyseMessage(message, localeTag) {
  const inner = { errors: [], ast: [], localeTag };
  try {
    inner.ast = parse(message);
  } catch (error) {
    inner.errors.push(`invalid ICU: ${error.message}`);
    return { arguments: [], tags: [], errors: inner.errors };
  }
  const result = checkImmutableLocale(inner);
  return { ...result, errors: inner.errors };
}

function isCritical(id, descriptors) {
  const description = descriptors.get(id)?.description ?? '';
  return (
    CRITICAL_PREFIXES.some((prefix) => id.startsWith(prefix)) ||
    description.startsWith('CRITICAL:')
  );
}

function sameJson(left, right) {
  return JSON.stringify(left) === JSON.stringify(right);
}

function checkCatalogueFile(path, tag, options) {
  const { failures, notes, descriptors, sourceAnalysis, criticalIds } = options;
  let raw;
  try {
    raw = readFileSync(path, 'utf8');
  } catch (error) {
    failures.push(`${tag}: could not read catalogue (${error.message})`);
    return null;
  }

  let catalogue;
  try {
    catalogue = JSON.parse(raw);
  } catch (error) {
    failures.push(`${tag}: catalogue is not valid JSON (${error.message})`);
    return null;
  }
  if (!catalogue || typeof catalogue !== 'object' || Array.isArray(catalogue)) {
    failures.push(`${tag}: catalogue must be a flat JSON object`);
    return null;
  }
  for (const [id, message] of Object.entries(catalogue)) {
    if (typeof message !== 'string') {
      failures.push(`${tag}: message ${id} is not a string`);
    }
  }

  const keys = Object.keys(catalogue);
  const sortedKeys = [...keys].sort();
  if (!sameJson(keys, sortedKeys)) {
    failures.push(`${tag}: catalogue keys are not sorted`);
  }
  const expectedRaw = `${JSON.stringify(catalogue, null, 2)}\n`;
  if (raw.replace(/\r\n/g, '\n') !== expectedRaw) {
    failures.push(
      `${tag}: catalogue formatting must be flat, sorted, two-space JSON with one line per message`
    );
  }

  const analysis = new Map();
  for (const id of Object.keys(catalogue)) {
    if (typeof catalogue[id] !== 'string') continue;
    const result = analyseMessage(catalogue[id], tag);
    analysis.set(id, result);
    for (const error of result.errors) {
      failures.push(`${tag}:${id}: ${error}`);
    }
    if (sourceAnalysis?.has(id)) {
      const source = sourceAnalysis.get(id);
      if (!sameJson(result.arguments, source.arguments)) {
        failures.push(
          `${tag}:${id}: placeholder/argument parity mismatch (expected ${JSON.stringify(source.arguments)}, got ${JSON.stringify(result.arguments)})`
        );
      }
      if (!sameJson(result.tags, source.tags)) {
        failures.push(
          `${tag}:${id}: tag parity mismatch (expected ${JSON.stringify(source.tags)}, got ${JSON.stringify(result.tags)})`
        );
      }
    }
  }
  return { catalogue, analysis, keys };
}

export function checkI18n(root = repoRoot) {
  const failures = [];
  const notes = [];

  if (!existsSync(join(root, 'src/i18n/locales.ts'))) {
    failures.push('registry src/i18n/locales.ts is missing');
  }
  const registry = parseRegistry(root, failures);
  const descriptors = collectDescriptors(root, failures);

  const localesDir = join(root, 'src/i18n/locales');
  const sourcePath = join(localesDir, `${SOURCE_TAG}.json`);
  if (!existsSync(sourcePath)) {
    failures.push(`source catalogue ${SOURCE_TAG}.json is missing`);
    return { failures, notes };
  }

  let sourceRawObject = null;
  try {
    sourceRawObject = JSON.parse(readFileSync(sourcePath, 'utf8'));
  } catch (error) {
    failures.push(`en-GB.json is not valid JSON (${error.message})`);
  }
  if (!sourceRawObject || typeof sourceRawObject !== 'object' || Array.isArray(sourceRawObject)) {
    failures.push('en-GB.json must be a flat JSON object');
    return { failures, notes };
  }

  const sourceKeysRaw = Object.keys(sourceRawObject).sort();
  const descriptorIds = [...descriptors.keys()].sort();
  if (!sameJson(sourceKeysRaw, descriptorIds)) {
    const onlySource = sourceKeysRaw.filter((id) => !descriptors.has(id));
    const onlyDescriptors = descriptorIds.filter((id) => !sourceKeysRaw.includes(id));
    if (onlySource.length > 0) {
      failures.push(`en-GB.json has keys without descriptors: ${onlySource.join(', ')}`);
    }
    if (onlyDescriptors.length > 0) {
      failures.push(`descriptors missing from en-GB.json: ${onlyDescriptors.join(', ')}`);
    }
  }

  const criticalIds = new Set(
    descriptorIds.filter((id) => isCritical(id, descriptors))
  );
  const sourceResult = checkCatalogueFile(sourcePath, SOURCE_TAG, {
    failures,
    notes,
    descriptors,
    sourceAnalysis: null,
    criticalIds
  });
  if (!sourceResult) return { failures, notes };
  const sourceMessages = sourceResult.catalogue;

  checkErrorCoverage(root, descriptors, sourceMessages, failures, notes);

  const registryByTag = new Map(registry.map((entry) => [entry.tag, entry]));

  // Registry/file agreement (the dev pseudo-locale file is generated and
  // never committed, so it is exempt from the file requirement).
  if (existsSync(localesDir)) {
    const catalogueFiles = readdirSync(localesDir)
      .filter((name) => name.endsWith('.json'))
      .sort();
    for (const file of catalogueFiles) {
      const tag = file.slice(0, -'.json'.length);
      if (tag === PSEUDO_TAG) continue;
      if (!registryByTag.has(tag)) {
        failures.push(`catalogue file ${file} has no registry entry`);
      }
    }
    for (const entry of registry) {
      if (entry.tag === PSEUDO_TAG) continue;
      if (!catalogueFiles.includes(`${entry.tag}.json`)) {
        failures.push(`registry entry ${entry.tag} has no catalogue file`);
      }
    }
  }

  for (const entry of registry) {
    if (entry.tag === SOURCE_TAG || entry.tag === PSEUDO_TAG) continue;
    const path = join(localesDir, `${entry.tag}.json`);
    if (!existsSync(path)) continue;

    const result = checkCatalogueFile(path, entry.tag, {
      failures,
      notes,
      descriptors,
      sourceAnalysis: sourceResult.analysis,
      criticalIds
    });
    if (!result) continue;

    const localeKeys = new Set(result.keys);
    const sourceKeyList = Object.keys(sourceMessages);
    const missing = sourceKeyList.filter((id) => !localeKeys.has(id));
    const extra = result.keys.filter((id) => !Object.hasOwn(sourceMessages, id));
    for (const id of extra) {
      failures.push(`${entry.tag}: extra key ${id}`);
    }

    const missingCritical = missing.filter((id) => criticalIds.has(id));
    const missingOther = missing.filter((id) => !criticalIds.has(id));
    const selectable = SELECTABLE_STATUSES.has(entry.status);

    if (missingCritical.length > 0) {
      const message = `${entry.tag}: missing critical key(s): ${missingCritical.join(', ')}`;
      if (selectable) failures.push(message);
      else notes.push(message);
    }
    if (missingOther.length > 0) {
      const message = `${entry.tag}: missing non-critical key(s): ${missingOther.join(', ')}`;
      if (entry.status === 'reviewed') {
        failures.push(`${message} (reviewed locales must be complete)`);
      } else {
        notes.push(message);
      }
    }
  }

  return { failures, notes };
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
  const { failures, notes } = checkI18n(root);
  for (const note of notes) {
    console.log(`i18n-check: note: ${note}`);
  }
  if (failures.length > 0) {
    for (const failure of failures) {
      console.error(`i18n-check: FAIL: ${failure}`);
    }
    process.exitCode = 1;
  } else {
    console.log('i18n-check: ok');
  }
}
