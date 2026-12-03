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

export const checks = [
  makeCheck({
    id: 'static:capabilities',
    finding: 'F-04',
    owner: 'G2',
    run() {
      const capability = readJson('src-tauri/capabilities/default.json');
      const actual = new Set(capability.permissions ?? []);
      const missing = [...EXPECTED_PERMISSIONS].filter((permission) => !actual.has(permission));
      const extra = [...actual].filter((permission) => !EXPECTED_PERMISSIONS.has(permission));

      assert(
        missing.length === 0 && extra.length === 0,
        `capability set differs; missing=[${missing.join(', ')}] extra=[${extra.join(', ')}]`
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
    status: 'pending',
    run() {
      const build = readText('src-tauri/build.rs');
      assert(
        /AppManifest::commands|app_manifest\s*\(\s*\)/.test(build),
        'build.rs does not declare a command allowlist (AppManifest::commands)'
      );
    }
  })
];
