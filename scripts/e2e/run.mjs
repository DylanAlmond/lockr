#!/usr/bin/env node
/**
 * Per-spec native E2E runner (#151).
 *
 * `@wdio/tauri-service@1.5.1` spawns the app once per WDIO process (in the
 * launcher's onPrepare), and `browser.reloadSession()` does not respawn it, so
 * Rust-side state and the data directory would be shared by every spec in one
 * run. This entrypoint therefore runs each spec in its own `wdio run` child
 * with a fresh temporary root, data directory and WebDriver port, and removes
 * the root afterwards.
 *
 * Usage:
 *   yarn test:e2e                          build once, then run every spec
 *   yarn test:e2e --no-build               reuse the existing debug binary
 *   yarn test:e2e --spec e2e/specs/x.ts    run one spec (still per-process)
 *   yarn test:e2e --update-visual-baseline replace this OS's visual baselines
 */
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import net from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../..', import.meta.url));
const specsDir = path.join(root, 'e2e', 'specs');
const binary = path.join(
  root,
  'src-tauri',
  'target',
  'debug',
  process.platform === 'win32' ? 'lockr.exe' : 'lockr'
);
const tauriCli = path.join(root, 'node_modules', '@tauri-apps', 'cli', 'tauri.js');
const wdioCli = path.join(root, 'node_modules', '@wdio', 'cli', 'bin', 'wdio.js');

function fail(message) {
  console.error(`[e2e] ${message}`);
  process.exit(1);
}

function parseArgs(argv) {
  const options = { specs: [], build: true, updateVisualBaseline: false };

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];

    if (arg === '--no-build') {
      options.build = false;
    } else if (arg === '--build') {
      options.build = true;
    } else if (arg === '--update-visual-baseline') {
      options.updateVisualBaseline = true;
    } else if (arg === '--spec') {
      const value = argv[index + 1];
      if (!value) fail('--spec needs a path');
      options.specs.push(path.resolve(root, value));
      index += 1;
    } else if (arg.startsWith('--spec=')) {
      options.specs.push(path.resolve(root, arg.slice('--spec='.length)));
    } else {
      fail(`unknown argument: ${arg}`);
    }
  }

  return options;
}

function discoverSpecs() {
  if (!existsSync(specsDir)) return [];

  return readdirSync(specsDir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith('.spec.ts'))
    .map((entry) => path.join(entry.parentPath, entry.name))
    .sort();
}

function run(args, env = process.env) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, args, { cwd: root, env, stdio: 'inherit' });
    child.on('error', (error) => {
      console.error(`[e2e] failed to start ${args[0]}: ${error.message}`);
      resolve(1);
    });
    child.on('exit', (code, signal) => resolve(signal ? 1 : (code ?? 1)));
  });
}

function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      const port = typeof address === 'object' && address ? address.port : 0;
      server.close(() => resolve(port));
    });
  });
}

/**
 * The service only probes for a free port when one is passed and never checks
 * that it is unused. A stale debug app (or `tauri dev`) answering /status on
 * the same port would be driven instead of the fresh one, so reject that.
 */
async function findUnusedPort() {
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const port = await freePort();
    let held = false;

    try {
      const response = await fetch(`http://127.0.0.1:${port}/status`, {
        signal: AbortSignal.timeout(1_000)
      });
      held = response.ok;
    } catch {
      held = false;
    }

    if (!held) return port;
  }

  throw new Error('could not find an unused WebDriver port');
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const specs = options.specs.length > 0 ? options.specs : discoverSpecs();

  if (specs.length === 0) fail('no specs found under e2e/specs');
  for (const spec of specs) {
    if (!existsSync(spec)) fail(`spec not found: ${spec}`);
  }

  if (options.build) {
    console.log('[e2e] building the debug app: yarn tauri build --debug --no-bundle');
    const code = await run([tauriCli, 'build', '--debug', '--no-bundle']);
    if (code !== 0) fail(`debug build failed (exit ${code})`);
  } else if (!existsSync(binary)) {
    fail(`debug binary missing at ${binary}; run without --no-build first`);
  }

  if (!existsSync(wdioCli)) fail(`WebdriverIO CLI missing at ${wdioCli}; run yarn install`);

  // Fresh visual diff/actual artefacts for this run; committed baselines live
  // under e2e/visual/baselines and are never removed here.
  rmSync(path.join(root, 'e2e', '.artifacts', 'visual'), {
    recursive: true,
    force: true
  });

  const updateVisualBaseline =
    options.updateVisualBaseline || process.env.LOCKR_VISUAL_UPDATE === '1';

  let failures = 0;

  for (const spec of specs) {
    const relative = path.relative(root, spec).split(path.sep).join('/');
    const runRoot = mkdtempSync(path.join(tmpdir(), 'lockr-e2e-'));
    const dataDir = path.join(runRoot, 'appdata');

    let port;
    try {
      port = await findUnusedPort();
    } catch (error) {
      rmSync(runRoot, { recursive: true, force: true });
      fail(error.message);
    }

    const env = {
      ...process.env,
      LOCKR_E2E_DATA_ROOT: runRoot,
      LOCKR_E2E_DATA_DIR: dataDir,
      LOCKR_E2E_PORT: String(port),
      ...(updateVisualBaseline ? { LOCKR_VISUAL_UPDATE: '1' } : {})
    };

    console.log(`\n[e2e] ${relative}`);
    console.log(`[e2e]   temp root: ${runRoot}`);
    console.log(`[e2e]   data dir:  ${dataDir}`);
    console.log(`[e2e]   port:      ${port}`);

    let code = 1;

    try {
      code = await run([wdioCli, 'run', 'wdio.conf.ts', '--spec', spec], env);

      // The strongest isolation proof: the app wrote its vault store under the
      // per-spec override, not the developer's real profile directory.
      const vaults = path.join(dataDir, 'vaults');
      if (code === 0 && !existsSync(vaults)) {
        console.error(`[e2e] the app never created ${vaults}; data isolation is broken`);
        code = 1;
      }
    } finally {
      rmSync(runRoot, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
      if (existsSync(runRoot)) {
        console.error(`[e2e] temp root was not removed: ${runRoot}`);
        code = 1;
      }
    }

    if (code === 0) {
      console.log(`[e2e] pass ${relative}`);
    } else {
      failures += 1;
      console.error(`[e2e] FAIL ${relative} (exit ${code})`);
    }
  }

  console.log('');
  if (failures > 0) {
    console.error(`[e2e] ${failures} of ${specs.length} spec(s) failed`);
    process.exitCode = 1;
  } else {
    console.log(`[e2e] all ${specs.length} spec(s) passed`);
  }
}

main().catch((error) => {
  console.error(`[e2e] ${error?.stack ?? error}`);
  process.exit(1);
});
