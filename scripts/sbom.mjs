/**
 * Generate a CycloneDX SBOM from the two lockfiles that decide what ships:
 * `yarn.lock` for the renderer and `src-tauri/Cargo.lock` for the core.
 *
 * The generator is deliberately dependency-free so it runs locally and in CI
 * without a network fetch or an extra binary. The output is gitignored; CI
 * uploads it as an artifact and the release workflow attaches it to the draft
 * release. See `docs/security/supply-chain.md`.
 *
 * Usage: node scripts/sbom.mjs [--output <path>]
 */
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const defaultOutput = join(root, 'docs/security/sbom.json');

function parseArgs(argv) {
  let output = defaultOutput;

  for (let index = 0; index < argv.length; index += 1) {
    if (argv[index] === '--output') {
      const value = argv[index + 1];
      if (!value) throw new Error('--output requires a path');
      output = value;
      index += 1;
    } else if (argv[index] === '--help' || argv[index] === '-h') {
      console.log('Usage: node scripts/sbom.mjs [--output <path>]');
      process.exit(0);
    } else {
      throw new Error(`unknown argument: ${argv[index]}`);
    }
  }

  return { output };
}

function read(relativePath) {
  return readFileSync(join(root, relativePath), 'utf8');
}

function npmPurl(name, version) {
  if (name.startsWith('@')) {
    const [scope, packageName] = name.slice(1).split('/');
    if (!scope || !packageName) throw new Error(`invalid npm package name: ${name}`);
    return `pkg:npm/%40${encodeURIComponent(scope)}/${encodeURIComponent(packageName)}@${encodeURIComponent(version)}`;
  }

  return `pkg:npm/${encodeURIComponent(name)}@${encodeURIComponent(version)}`;
}

function cargoPurl(name, version) {
  return `pkg:cargo/${encodeURIComponent(name)}@${encodeURIComponent(version)}`;
}

function componentFromYarnResolution(resolution, version) {
  if (!resolution || !version || resolution.includes('@workspace:')) return null;

  const npm = resolution.match(/^(.+?)@npm:(.+)$/);
  if (npm) {
    return { name: npm[1], version };
  }

  const patched = resolution.match(/^(.+?)@patch:.*?@npm%3A/);
  if (patched) {
    return { name: patched[1], version };
  }

  return null;
}

function parseYarnLock(text) {
  const components = [];
  let resolution = null;
  let version = null;

  function flush() {
    const component = componentFromYarnResolution(resolution, version);
    if (component) {
      components.push({
        type: 'library',
        name: component.name,
        version: component.version,
        purl: npmPurl(component.name, component.version)
      });
    }

    resolution = null;
    version = null;
  }

  for (const line of text.split(/\r?\n/)) {
    if (line.trim() === '' || line.trimStart().startsWith('#')) {
      if (line.trim() === '') flush();
      continue;
    }

    if (!/^\s/.test(line)) {
      flush();
      continue;
    }

    const versionMatch = line.match(/^\s+version:\s*(?:"([^"]+)"|(\S+))\s*$/);
    if (versionMatch) {
      version = versionMatch[1] ?? versionMatch[2];
      continue;
    }

    const resolutionMatch = line.match(/^\s+resolution:\s*"([^"]+)"\s*$/);
    if (resolutionMatch) resolution = resolutionMatch[1];
  }

  flush();
  return components;
}

function parseCargoLock(text) {
  const components = [];
  let current = null;

  function flush() {
    if (current?.name && current?.version && current.source) {
      components.push({
        type: 'library',
        name: current.name,
        version: current.version,
        purl: cargoPurl(current.name, current.version)
      });
    }

    current = null;
  }

  for (const line of text.split(/\r?\n/)) {
    if (line.trim() === '[[package]]') {
      flush();
      current = {};
      continue;
    }

    if (!current) continue;

    const name = line.match(/^name = "(.+)"$/);
    if (name) {
      current.name = name[1];
      continue;
    }

    const version = line.match(/^version = "(.+)"$/);
    if (version) {
      current.version = version[1];
      continue;
    }

    const source = line.match(/^source = "(.+)"$/);
    if (source) current.source = source[1];
  }

  flush();
  return components;
}

function stableSerial(purls) {
  // SHA-1 is the UUID-v5 name hash, not a security primitive here: the serial
  // only makes two runs over the same lockfiles produce the same document.
  const digest = createHash('sha1').update(purls.join('\n')).digest();
  digest[6] = (digest[6] & 0x0f) | 0x50;
  digest[8] = (digest[8] & 0x3f) | 0x80;
  const hex = digest.toString('hex');

  return `urn:uuid:${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

function buildBom() {
  const packageJson = JSON.parse(read('package.json'));
  const tauriConfig = JSON.parse(read('src-tauri/tauri.conf.json'));
  const appVersion = tauriConfig.version ?? packageJson.version;
  const byPurl = new Map();

  for (const component of [
    ...parseYarnLock(read('yarn.lock')),
    ...parseCargoLock(read('src-tauri/Cargo.lock'))
  ]) {
    byPurl.set(component.purl, component);
  }

  const components = [...byPurl.values()].sort((left, right) =>
    left.purl.localeCompare(right.purl)
  );

  return {
    bomFormat: 'CycloneDX',
    specVersion: '1.5',
    serialNumber: stableSerial(components.map((component) => component.purl)),
    version: 1,
    metadata: {
      component: {
        type: 'application',
        'bom-ref': `${packageJson.name}@${appVersion}`,
        name: packageJson.name,
        // The release artefact is the Tauri app, so its version is authoritative.
        version: appVersion
      }
    },
    components
  };
}

const { output } = parseArgs(process.argv.slice(2));
const bom = buildBom();
const absoluteOutput = isAbsolute(output) ? output : resolve(root, output);

mkdirSync(dirname(absoluteOutput), { recursive: true });
writeFileSync(absoluteOutput, `${JSON.stringify(bom, null, 2)}\n`);

console.log(
  `wrote ${relative(root, absoluteOutput) || absoluteOutput} (${bom.components.length} components)`
);
