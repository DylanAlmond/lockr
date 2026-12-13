#!/usr/bin/env node
/**
 * Release-posture scan for the native E2E harness (#150).
 *
 * The static controls pin the source: `tauri-plugin-wdio-webdriver` is a
 * debug-only dependency, its registration sits behind
 * `#[cfg(debug_assertions)]`, and `LOCKR_E2E_DATA_DIR` is compiled out. This
 * script pins the artefact those controls claim to produce by building the
 * release profile and scanning the binary.
 *
 * The scan is needed because `[target.'cfg(debug_assertions)'.dependencies]` is
 * not profile-aware: Cargo does not treat it like an item-level cfg, so the
 * Cargo section alone cannot prove the driver is absent from a release build.
 *
 * The frontend bundle must already exist (`yarn build`, or a prior
 * `yarn test:e2e`); `cargo build --release` embeds `dist/` through
 * `tauri-build` and fails with a clear Tauri error if it is missing.
 *
 * Usage: yarn test:e2e:release-posture
 */
import { spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../..', import.meta.url));
const manifest = path.join(root, 'src-tauri', 'Cargo.toml');
const binary = path.join(
  root,
  'src-tauri',
  'target',
  'release',
  process.platform === 'win32' ? 'lockr.exe' : 'lockr'
);

/**
 * Strings only the embedded WebDriver server contributes: its environment
 * variable, the crate under both spellings Cargo and rustc emit, and its
 * startup log line. None of them belongs in a release artefact.
 */
const NEEDLES = [
  'TAURI_WEBDRIVER_PORT',
  'tauri_plugin_wdio_webdriver',
  'tauri-plugin-wdio-webdriver',
  'tauri-plugin-webdriver is ready'
];

function buildRelease() {
  return new Promise((resolve, reject) => {
    const child = spawn('cargo', ['build', '--release', '--manifest-path', manifest], {
      cwd: root,
      stdio: 'inherit'
    });

    child.on('error', reject);
    child.on('exit', (code, signal) => resolve(signal ? 1 : (code ?? 1)));
  });
}

function scan(buffer) {
  return NEEDLES.filter((needle) => buffer.includes(Buffer.from(needle)));
}

async function main() {
  console.log('[e2e] building the release app: cargo build --release');
  const code = await buildRelease();

  if (code !== 0) {
    console.error(`[e2e] release build failed (exit ${code})`);
    process.exit(1);
  }

  if (!existsSync(binary)) {
    console.error(`[e2e] release binary missing at ${binary}`);
    process.exit(1);
  }

  const found = scan(readFileSync(binary));

  if (found.length > 0) {
    console.error(
      `[e2e] FAIL release posture: ${path.basename(binary)} contains the debug-only WebDriver driver:`
    );
    for (const needle of found) console.error(`[e2e]   ${needle}`);
    console.error(
      '[e2e] The plugin must stay behind #[cfg(debug_assertions)]; a release build must not carry it.'
    );
    process.exit(1);
  }

  console.log(
    `[e2e] PASS release posture: ${path.basename(binary)} contains none of ${NEEDLES.length} WebDriver marker(s)`
  );
}

main().catch((error) => {
  console.error(`[e2e] ${error?.stack ?? error}`);
  process.exit(1);
});
