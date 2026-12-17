import { exists, readText, walk, assert, makeCheck } from './lib.mjs';
import { readSeedMasterPassword } from './fixture-secret.mjs';

function distFiles() {
  assert(exists('dist'), 'dist/ is missing — run `yarn build` before `yarn test:compliance`');
  const files = walk('dist', ['']);
  assert(files.length > 0, 'dist/ is empty — run `yarn build` first');
  return files;
}

function envToken(env) {
  const line = env
    .split(/\r?\n/)
    .find((entry) => entry.startsWith('VITE_LOGO_API_TOKEN='));
  if (!line) return null;
  const value = line.slice('VITE_LOGO_API_TOKEN='.length).trim();
  return value.length > 8 ? value : null;
}

function assertAbsent(files, needles, scope) {
  for (const [needle, label] of needles) {
    const hits = files.filter((file) => file.text.includes(needle));
    assert(
      hits.length === 0,
      `${label} is present in ${scope}: ${hits.map((file) => file.path).join(', ')}`
    );
  }
}

export const checks = [
  makeCheck({
    id: 'static:bundle-sourcemaps',
    owner: 'G2',
    run() {
      const files = distFiles();
      const maps = files.filter((file) => file.path.endsWith('.map'));
      assert(maps.length === 0, `source map(s) shipped: ${maps.map((file) => file.path).join(', ')}`);

      const markers = files.filter((file) => file.text.includes('sourceMappingURL'));
      assert(
        markers.length === 0,
        `sourceMappingURL found in: ${markers.map((file) => file.path).join(', ')}`
      );
    }
  }),

  makeCheck({
    id: 'static:sourcemap-config',
    finding: 'F-07',
    owner: 'G2',
    run() {
      const config = readText('vite.config.ts');
      const line = config.split(/\r?\n/).find((entry) => /^\s*sourcemap\s*:/.test(entry));
      assert(line, 'vite.config.ts has no build.sourcemap setting');
      assert(
        /^\s*sourcemap\s*:\s*process\.env\.TAURI_ENV_DEBUG\s*===\s*'true'\s*,?\s*$/.test(line),
        `build.sourcemap must be exactly process.env.TAURI_ENV_DEBUG === 'true', got: ${line.trim()}`
      );
    }
  }),

  makeCheck({
    id: 'static:bundle-secrets',
    owner: 'G10',
    run() {
      const files = distFiles();
      const env = exists('.env') ? readText('.env') : '';
      const token = envToken(env);

      const bundleNeedles = [
        ['logo.dev', 'logo.dev'],
        ['VITE_LOGO_API_TOKEN', 'the token variable name'],
        ['Dev seed data', 'the dev seed fixture'],
        [readSeedMasterPassword(), 'the dev fixture password']
      ];
      if (token) bundleNeedles.push([token, 'the .env token value']);
      assertAbsent(files, bundleNeedles, 'the bundle');

      // F-26: the dead Logo.dev path must be absent from source, not merely
      // tree-shaken out of the bundle.
      assertAbsent(
        walk('src', ['']),
        [
          ['fetchBrandLogoAsBase64', 'fetchBrandLogoAsBase64'],
          ['VITE_LOGO_API_TOKEN', 'VITE_LOGO_API_TOKEN'],
          ['logo.dev', 'logo.dev']
        ],
        'source'
      );

      assert(
        !env.includes('VITE_LOGO_API_TOKEN'),
        '.env still defines VITE_LOGO_API_TOKEN'
      );
    }
  }),

  makeCheck({
    id: 'static:bundle-dead-code',
    owner: 'G10',
    run() {
      const files = distFiles();
      for (const needle of ['Dev seed data', 'seed.ts', 'MASTER_PASSWORD']) {
        const hits = files.filter((file) => file.text.includes(needle));
        assert(hits.length === 0, `${needle} is present in: ${hits.map((file) => file.path).join(', ')}`);
      }
    }
  }),

  makeCheck({
    id: 'static:bundle-external-hosts',
    owner: 'G2',
    run() {
      const files = distFiles();
      // formatjs.github.io appears only in @formatjs/intl diagnostic strings
      // (never fetched); w3.org/vuejs.org are existing library strings.
      const allowed = new Set(['www.w3.org', 'vuejs.org', 'formatjs.github.io']);
      const hosts = new Set();

      for (const file of files) {
        for (const match of file.text.matchAll(/https?:\/\/([^/"'\s)<>]+)/g)) {
          hosts.add(match[1].toLowerCase());
        }
      }

      const unexpected = [...hosts].filter((host) => !allowed.has(host));
      assert(
        unexpected.length === 0,
        `unexpected external host(s) in dist/: ${unexpected.join(', ')}`
      );
    }
  })
];
