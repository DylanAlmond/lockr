import { readdirSync } from 'node:fs';
import { readJson, readText, pathOf, assert, makeCheck } from './lib.mjs';

const PLUGIN = 'tauri-plugin-wdio-webdriver';
const PLUGIN_CRATE = 'tauri_plugin_wdio_webdriver';
const DEBUG_SECTION = /^\[target\.(['"])cfg\(debug_assertions\)\1\.dependencies\]$/;
const CAPABILITIES_DIR = 'src-tauri/capabilities';

/** The environment variable that redirects the E2E app data directory. */
const DATA_DIR_OVERRIDE = 'LOCKR_E2E_DATA_DIR';

/**
 * Index of the `fn` a line belongs to, or -1 when it is outside every
 * function body.
 */
function enclosingFunction(lines, index) {
  for (let cursor = index; cursor >= 0; cursor -= 1) {
    if (/^\s*(pub\s+)?fn\s+/.test(lines[cursor])) return cursor;
  }
  return -1;
}

/**
 * Capability files a release build could ship. Reading the directory keeps the
 * static suite free of a `git` subprocess. A capability generated for a local
 * E2E run (`e2e.json`) is deliberately skipped: the control is over what the
 * committed tree ships, and that generated file is not part of it.
 */
function capabilityFiles() {
  return readdirSync(pathOf(CAPABILITIES_DIR))
    .filter((name) => name.endsWith('.json') && name !== 'e2e.json')
    .sort()
    .map((name) => `${CAPABILITIES_DIR}/${name}`);
}

function isTomlComment(line) {
  return line.trim().startsWith('#');
}

function cargoSectionOf(lines) {
  const sections = [];
  let current = null;

  lines.forEach((line, index) => {
    const header = line.trim().match(/^\[[^\]]+\]$/);
    if (header) current = { name: header[0], start: index };
    sections.push(current);
  });

  return sections;
}

/**
 * `[target.'cfg(debug_assertions)'.dependencies]` is not profile-aware: Cargo
 * does not evaluate `debug_assertions` for target-specific dependency selection
 * the way rustc evaluates it for an item, so the plugin can still be resolved
 * (and linked) in a release build. The real release guarantee is the
 * `#[cfg(debug_assertions)]` registration in `lib.rs` plus
 * `scripts/e2e/release-posture.mjs`, which scans the built release binary.
 */
export const checks = [
  makeCheck({
    id: 'static:wdio-release-posture',
    finding: '#150',
    owner: '#150',
    run() {
      // The embedded WebDriver server is a debug-only build input. A release
      // build must not resolve the plugin, register it, or grant it a
      // permission.
      const cargo = readText('src-tauri/Cargo.toml');
      const cargoLines = cargo.split(/\r?\n/);
      const sections = cargoSectionOf(cargoLines);
      const debugDependencyLines = cargoLines.filter((_, index) =>
        DEBUG_SECTION.test(sections[index]?.name ?? '')
      );

      assert(
        debugDependencyLines.length > 0,
        `Cargo.toml has no [target.'cfg(debug_assertions)'.dependencies] section`
      );
      assert(
        debugDependencyLines.some((line) => line.includes(PLUGIN)),
        `${PLUGIN} is not a debug-only target dependency`
      );

      const outsideDebug = cargoLines.filter(
        (line, index) =>
          !isTomlComment(line) &&
          line.includes(PLUGIN) &&
          !DEBUG_SECTION.test(sections[index]?.name ?? '')
      );
      assert(
        outsideDebug.length === 0,
        `${PLUGIN} appears outside the debug-only dependency section: ${outsideDebug
          .map((line) => line.trim())
          .join('; ')}`
      );

      assert(
        !/tauri-plugin-wdio(?!-webdriver)/.test(cargo.replace(/^#.*$/gm, '')),
        'tauri-plugin-wdio must not be a Cargo dependency'
      );

      // The registration is gated, not merely commented about.
      const lib = readText('src-tauri/src/lib.rs');
      const libLines = lib.split(/\r?\n/);
      const runIndex = libLines.findIndex((line) => /^pub fn run\(\)/.test(line));
      assert(runIndex !== -1, 'lib.rs has no run()');

      const registrations = libLines
        .map((line, index) => ({ line, index }))
        .filter(({ line }) => !line.trim().startsWith('//') && line.includes(PLUGIN_CRATE));
      assert(registrations.length > 0, `lib.rs does not register ${PLUGIN}`);

      for (const { line, index } of registrations) {
        assert(
          index > runIndex,
          `lib.rs registers ${PLUGIN} outside run(): ${line.trim()}`
        );
        assert(
          libLines[index - 1]?.trim() === '#[cfg(debug_assertions)]',
          `lib.rs registers ${PLUGIN} without an adjacent #[cfg(debug_assertions)] gate: ${line.trim()}`
        );
      }

      // No committed capability may grant a wdio: permission.
      const capabilities = capabilityFiles();
      assert(capabilities.length > 0, 'no capability files were found');
      for (const path of capabilities) {
        const text = readText(path);
        assert(
          !/\bwdio[-a-z]*:/.test(text),
          `${path} grants a wdio: permission`
        );
      }

      // The Tauri configuration must stay test-agnostic: no global Tauri
      // object (the wdio guest shim needs it) and no plugin entry.
      const config = readJson('src-tauri/tauri.conf.json');
      assert(config.app?.withGlobalTauri !== true, 'tauri.conf.json enables withGlobalTauri');
      assert(
        !JSON.stringify(config).toLowerCase().includes('wdio'),
        'tauri.conf.json references the wdio plugin'
      );

      assert(
        !readText('src-tauri/capabilities/default.json').includes('wdio'),
        'the default capability grants a wdio permission'
      );
    }
  }),

  makeCheck({
    id: 'static:wdio-e2e-data-dir',
    finding: '#151',
    owner: '#151',
    run() {
      // APPDATA cannot redirect Tauri on Windows (app_data_dir() comes from the
      // known folder), so debug builds honour LOCKR_E2E_DATA_DIR. The override
      // is a test affordance: it must be compiled out of release builds, which
      // is only true while every read sits inside a #[cfg(debug_assertions)]
      // function.
      const lines = readText('src-tauri/src/lib.rs').split(/\r?\n/);
      const reads = lines
        .map((line, index) => ({ line, index }))
        .filter(
          ({ line }) => !line.trim().startsWith('//') && line.includes(DATA_DIR_OVERRIDE)
        );

      assert(reads.length > 0, `lib.rs never reads ${DATA_DIR_OVERRIDE}`);

      for (const { line, index } of reads) {
        const fnIndex = enclosingFunction(lines, index);
        assert(fnIndex !== -1, `${DATA_DIR_OVERRIDE} is read outside a function: ${line.trim()}`);
        assert(
          lines[fnIndex - 1]?.trim() === '#[cfg(debug_assertions)]',
          `lib.rs reads ${DATA_DIR_OVERRIDE} in a function without an adjacent #[cfg(debug_assertions)] gate: ${lines[fnIndex].trim()}`
        );
      }

      // The release half of the resolver must stay free of the override.
      const releaseIndex = lines.findIndex(
        (line, index) =>
          lines[index - 1]?.trim() === '#[cfg(not(debug_assertions))]' &&
          /^\s*fn\s+resolve_app_data_dir/.test(line)
      );
      assert(releaseIndex !== -1, 'lib.rs has no release-only resolve_app_data_dir');
    }
  })
];
