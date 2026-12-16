import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parse, TYPE } from '@formatjs/icu-messageformat-parser';
import { printAST } from '@formatjs/icu-messageformat-parser/printer.js';

const scriptDir = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(scriptDir, '..');
const defaultInput = join(repoRoot, 'src/i18n/locales/en-GB.json');
const defaultOutput = join(repoRoot, 'src/i18n/locales/en-XA.json');

const ACCENTS = {
  a: 'å', b: 'ƀ', c: 'ç', d: 'ð', e: 'é', f: 'ƒ', g: 'ĝ', h: 'ĥ', i: 'í',
  j: 'ĵ', k: 'ķ', l: 'ļ', m: 'ɱ', n: 'ñ', o: 'ö', p: 'þ', q: 'ǫ', r: 'ŕ',
  s: 'š', t: 'ţ', u: 'û', v: 'ṽ', w: 'ŵ', x: 'ẋ', y: 'ý', z: 'ž',
  A: 'Å', B: 'Ɓ', C: 'Ç', D: 'Ð', E: 'É', F: 'Ƒ', G: 'Ĝ', H: 'Ĥ', I: 'Í',
  J: 'Ĵ', K: 'Ķ', L: 'Ļ', M: 'Ṁ', N: 'Ñ', O: 'Ö', P: 'Þ', Q: 'Ǫ', R: 'Ŕ',
  S: 'Š', T: 'Ţ', U: 'Û', V: 'Ṽ', W: 'Ŵ', X: 'Ẋ', Y: 'Ý', Z: 'Ž'
};

function accent(value) {
  return value.replace(/[A-Za-z]/g, (character) => ACCENTS[character] ?? character);
}

function pad(value) {
  const padding = Math.max(1, Math.round(value.length * 0.4));
  return `${value}${'~'.repeat(padding)}`;
}

function transformLiteral(value) {
  return pad(accent(value));
}

function transformNodes(nodes) {
  return nodes.map((node) => {
    if (node.type === TYPE.literal) {
      return { ...node, value: transformLiteral(node.value) };
    }
    if (node.type === TYPE.tag) {
      return { ...node, children: transformNodes(node.children) };
    }
    if (node.type === TYPE.plural || node.type === TYPE.select) {
      const options = {};
      for (const [key, option] of Object.entries(node.options)) {
        options[key] = { ...option, value: transformNodes(option.value) };
      }
      return { ...node, options };
    }
    return node;
  });
}

/** Pseudo-translate one ICU message: accents, [!! markers !!], ~40% padding. */
export function pseudoTranslate(message) {
  const ast = parse(message);
  const wrapped = [
    { type: TYPE.literal, value: '[!! ' },
    ...transformNodes(ast),
    { type: TYPE.literal, value: ' !!]' }
  ];
  return printAST(wrapped);
}

/** Deterministic sorted pseudo catalogue from the English source catalogue. */
export function generatePseudoCatalogue(source) {
  const result = {};
  for (const key of Object.keys(source).sort()) {
    result[key] = pseudoTranslate(source[key]);
  }
  return result;
}

/** Flat, sorted, two-space JSON with one line per message and trailing newline. */
export function formatCatalogue(catalogue) {
  const sorted = {};
  for (const key of Object.keys(catalogue).sort()) {
    sorted[key] = catalogue[key];
  }
  return `${JSON.stringify(sorted, null, 2)}\n`;
}

function parseArgs(argv) {
  const options = { input: defaultInput, output: defaultOutput };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--input' && argv[index + 1]) {
      options.input = resolve(argv[++index]);
    } else if (arg === '--output' && argv[index + 1]) {
      options.output = resolve(argv[++index]);
    }
  }
  return options;
}

function isDirectRun() {
  if (!process.argv[1]) return false;
  return pathToFileURL(resolve(process.argv[1])).href === import.meta.url;
}

if (isDirectRun()) {
  const options = parseArgs(process.argv.slice(2));
  const source = JSON.parse(readFileSync(options.input, 'utf8'));
  const pseudo = generatePseudoCatalogue(source);
  writeFileSync(options.output, formatCatalogue(pseudo), 'utf8');
  console.log(
    `i18n-pseudo: wrote ${Object.keys(pseudo).length} message(s) to ${options.output}`
  );
}
