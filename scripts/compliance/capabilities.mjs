import { readJson, readText, assert, makeCheck } from './lib.mjs';

const EXPECTED_PERMISSIONS = new Set([
  'core:event:default',
  'core:app:allow-version',
  'core:window:allow-close',
  'core:window:allow-minimize',
  'core:window:allow-toggle-maximize',
  'core:window:allow-internal-toggle-maximize',
  'core:window:allow-is-maximized',
  'core:window:allow-start-dragging'
]);

function commandsFromHandler(lib) {
  const block = lib.match(/generate_handler!\s*\[([\s\S]*?)\]/);
  assert(block, 'lib.rs has no generate_handler! block');

  return block[1]
    .split(',')
    .map((entry) => entry.replace(/\/\/.*$/gm, '').trim())
    .filter(Boolean)
    .map((entry) => entry.split('::').pop().trim());
}

function commandsFromBuild(build) {
  const block = build.match(/const COMMANDS:\s*&\[&str\]\s*=\s*&\[([\s\S]*?)\];/);
  assert(block, 'build.rs does not define COMMANDS');
  return [...block[1].matchAll(/"([A-Za-z0-9_]+)"/g)].map((match) => match[1]);
}

function commandsFromCapability(capability) {
  const permissions = (capability.permissions ?? []).filter((permission) =>
    permission.startsWith('allow-')
  );
  return permissions.map((permission) =>
    permission.slice('allow-'.length).replaceAll('-', '_')
  );
}

function assertUnique(label, values) {
  assert(new Set(values).size === values.length, `${label} lists a duplicate`);
}

function assertParity(label, actual, expected) {
  const actualSet = new Set(actual);
  const expectedSet = new Set(expected);
  const missing = [...expectedSet].filter((value) => !actualSet.has(value));
  const extra = [...actualSet].filter((value) => !expectedSet.has(value));

  assert(
    missing.length === 0 && extra.length === 0,
    `${label} differ; missing=[${missing.join(', ')}] extra=[${extra.join(', ')}]`
  );
}

export const checks = [
  makeCheck({
    id: 'static:capabilities',
    finding: 'F-04',
    owner: 'G2',
    run() {
      const capability = readJson('src-tauri/capabilities/default.json');
      const permissions = capability.permissions ?? [];
      assertUnique('the capability', permissions);

      const corePermissions = permissions.filter((permission) =>
        permission.startsWith('core:')
      );
      assertParity('core capability set', corePermissions, EXPECTED_PERMISSIONS);

      const malformed = permissions.filter(
        (permission) =>
          !permission.startsWith('core:') && !permission.startsWith('allow-')
      );
      assert(
        malformed.length === 0,
        `unexpected non-core permission(s): ${malformed.join(', ')}`
      );
    }
  }),

  makeCheck({
    id: 'static:capabilities-opener',
    finding: 'F-02',
    owner: 'G2',
    run() {
      const capability = readJson('src-tauri/capabilities/default.json');
      const opener = (capability.permissions ?? []).filter((permission) =>
        permission.startsWith('opener:')
      );
      assert(opener.length === 0, `opener permission(s) still granted: ${opener.join(', ')}`);

      const cargo = readText('src-tauri/Cargo.toml');
      assert(!cargo.includes('tauri-plugin-opener'), 'tauri-plugin-opener is still a Cargo dependency');

      const lib = readText('src-tauri/src/lib.rs');
      assert(!lib.includes('tauri_plugin_opener'), 'tauri_plugin_opener is still registered in lib.rs');
      assert(
        !lib.includes('.plugin(tauri_plugin_opener::init())'),
        'the opener plugin is still registered in lib.rs'
      );

      const pkg = readJson('package.json');
      const dependencies = { ...pkg.dependencies, ...pkg.devDependencies };
      assert(
        !('@tauri-apps/plugin-opener' in dependencies),
        '@tauri-apps/plugin-opener is still a package dependency'
      );
    }
  }),

  makeCheck({
    id: 'static:command-scope',
    finding: 'F-05',
    owner: 'G11',
    run() {
      const build = readText('src-tauri/build.rs');
      const lib = readText('src-tauri/src/lib.rs');
      const capability = readJson('src-tauri/capabilities/default.json');

      assert(
        /AppManifest::new\(\)\.commands\(COMMANDS\)/.test(build),
        'build.rs does not pass COMMANDS to AppManifest::new().commands'
      );
      assert(
        /tauri_build::try_build|tauri_build::build/.test(build),
        'build.rs does not run tauri-build'
      );
      assert(
        (capability.windows ?? []).includes('main'),
        'the default capability does not cover the main window'
      );

      const buildCommands = commandsFromBuild(build);
      const handlerCommands = commandsFromHandler(lib);
      const capabilityCommands = commandsFromCapability(capability);

      assert(buildCommands.length > 0, 'the build command allowlist is empty');
      assertUnique('build.rs COMMANDS', buildCommands);
      assertUnique('generate_handler!', handlerCommands);
      assertUnique('the capability app command set', capabilityCommands);

      assertParity('build.rs COMMANDS vs generate_handler!', buildCommands, handlerCommands);
      assertParity('capability allow-* vs COMMANDS', capabilityCommands, buildCommands);
    }
  })
];
