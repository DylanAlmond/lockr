import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('.', import.meta.url));
const isWindows = process.platform === 'win32';
const binary = path.join(root, 'src-tauri', 'target', 'debug', isWindows ? 'lockr.exe' : 'lockr');

if (!existsSync(binary)) {
  throw new Error(
    `Debug binary missing at ${binary}. Run: yarn test:e2e (which builds it) or yarn tauri build --debug --no-bundle.`
  );
}

/**
 * `scripts/e2e/run.mjs` gives every spec its own temp root, app data directory
 * and WebDriver port. A direct `wdio run` gets a throwaway root, the plugin's
 * default port, and removes the root in `onComplete` so debugging does not
 * leave one behind per run.
 */
const createdDataRoot = !process.env.LOCKR_E2E_DATA_ROOT;
const dataRoot =
  process.env.LOCKR_E2E_DATA_ROOT ?? mkdtempSync(path.join(tmpdir(), 'lockr-e2e-direct-'));
const dataDir = process.env.LOCKR_E2E_DATA_DIR ?? path.join(dataRoot, 'appdata');
const embeddedPort = process.env.LOCKR_E2E_PORT ? Number(process.env.LOCKR_E2E_PORT) : 4445;
const artifacts = path.join(root, 'e2e', '.artifacts');

/**
 * Native WebView2, WKWebView and WebKitGTK rasterise text and CSS differently
 * (fonts, subpixel AA, scrollbars), so every OS keeps its own committed
 * baseline directory. `formatImageName` appends the runtime DPR so a display
 * scaling change cannot silently compare against a differently sized image.
 */
function baselineOs(): 'windows' | 'macos' | 'linux' {
  if (process.platform === 'win32') return 'windows';
  if (process.platform === 'darwin') return 'macos';
  return 'linux';
}

const updateVisualBaseline =
  process.argv.includes('--update-visual-baseline') ||
  process.env.LOCKR_VISUAL_UPDATE === '1';
// @wdio/image-comparison-core detects update mode from process.argv; mirror
// our injected env flag there so existing baselines are replaced too.
if (updateVisualBaseline && !process.argv.includes('--update-visual-baseline')) {
  process.argv.push('--update-visual-baseline');
}
const visualBaselineFolder = path.join(root, 'e2e', 'visual', 'baselines', baselineOs());
const visualScreenshotFolder = path.join(artifacts, 'visual');

if (!Number.isInteger(embeddedPort) || embeddedPort <= 0 || embeddedPort > 65_535) {
  throw new Error(`LOCKR_E2E_PORT is not a usable port: ${process.env.LOCKR_E2E_PORT}`);
}

/**
 * The app must resolve `app_data_dir()` to `dataDir`. Setting `APPDATA` is not
 * enough on Windows: Tauri reads the known folder, not the environment, so
 * debug builds honour `LOCKR_E2E_DATA_DIR` (#151). The platform variables are
 * still set for Linux/macOS and for completeness.
 */
const appEnv: Record<string, string> = {
  ...(process.platform === 'linux' ? { XDG_DATA_HOME: dataRoot } : {}),
  ...(process.platform === 'darwin' ? { HOME: dataRoot } : {}),
  ...(isWindows ? { APPDATA: path.join(dataRoot, 'Roaming') } : {}),
  LOCKR_E2E_DATA_DIR: dataDir
};

export const config: WebdriverIO.Config = {
  runner: 'local',
  specs: ['./e2e/specs/**/*.spec.ts'],
  exclude: [],
  // One window, one session, one data directory at a time.
  maxInstances: 1,
  logLevel: 'info',
  bail: 0,
  waitforTimeout: 15_000,
  connectionRetryTimeout: 120_000,
  // A retry re-attaches to the same app process, so a dirty retry would hide
  // leaked state. The runner starts a fresh process and data dir per spec.
  connectionRetryCount: 1,
  specFileRetries: 0,
  outputDir: artifacts,
  framework: 'mocha',
  mochaOpts: { ui: 'bdd', timeout: 120_000 },
  reporters: ['spec'],

  services: [
    [
      '@wdio/tauri-service',
      {
        driverProvider: 'embedded',
        appBinaryPath: binary,
        embeddedPort,
        env: appEnv,
        // A cold debug Tauri build can take a while to paint its first frame.
        startTimeout: 90_000,
        statusPollTimeout: 5_000,
        captureBackendLogs: true,
        backendLogLevel: 'debug'
        // captureFrontendLogs needs @wdio/tauri-plugin, which ADR-0003 rules
        // out (it requires withGlobalTauri). Do not enable it.
      }
    ],
    [
      '@wdio/visual-service',
      {
        // Committed per-OS baselines; missing baselines fail unless a
        // deliberate update run is requested with `--update-visual-baseline`.
        baselineFolder: visualBaselineFolder,
        screenshotPath: visualScreenshotFolder,
        formatImageName: '{tag}-dpr-{dpr}',
        savePerInstance: false,
        autoSaveBaseline: updateVisualBaseline,
        clearRuntimeFolder: false,
        alwaysSaveActualImage: true,
        disableBlinkingCursor: true,
        disableCSSAnimation: true,
        waitForFontsLoaded: true,
        hideScrollBars: true,
        ignoreRegionPadding: 1
      }
    ]
  ],

  capabilities: [
    {
      browserName: 'tauri',
      'tauri:options': { application: binary }
      // The Tauri-specific keys come from the service's type augmentation;
      // @wdio/types' RequestedStandaloneCapabilities does not know them.
    } as WebdriverIO.Capabilities
  ],

  before: async () => {
    // Lockr has exactly one window. Declaring it explicitly disables the
    // service's focus recovery, which needs the deliberately absent guest
    // plugin and otherwise costs a 5 s eval timeout on every `$`/click.
    await browser.switchToWindow('main');

    // Proves the app actually used the per-spec data directory: VaultManager
    // creates `<app data dir>/vaults` during setup, before any spec runs.
    const vaults = path.join(dataDir, 'vaults');
    if (!existsSync(vaults)) {
      throw new Error(
        `The app did not use LOCKR_E2E_DATA_DIR=${dataDir}: ${vaults} does not exist.`
      );
    }
  },

  afterTest: async (test, _context, result) => {
    if (result.passed && !result.error) return;

    const screenshots = path.join(artifacts, 'screenshots');
    mkdirSync(screenshots, { recursive: true });

    const stem = `${new Date().toISOString().replace(/[:.]/g, '-')}-${(test.title ?? 'failed')
      .replace(/[^\w.-]+/g, '-')
      .slice(0, 80)}`;

    // afterTest still has a live session; afterSession is too late.
    try {
      await browser.saveScreenshot(path.join(screenshots, `${stem}.png`));
    } catch {
      /* the app may already be gone; the backend log still covers it */
    }
    try {
      writeFileSync(path.join(screenshots, `${stem}.html`), await browser.getPageSource());
    } catch {
      /* ignore */
    }
  },

  /**
   * Only a throwaway root this config created is removed. The orchestrator owns
   * the per-spec root and its cleanup, so a run started by `run.mjs` must not
   * delete it first.
   */
  onComplete: () => {
    if (!createdDataRoot) return;

    rmSync(dataRoot, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
};
