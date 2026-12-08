import { readJson, assert, makeCheck } from './lib.mjs';

function cspText(csp) {
  if (!csp) return '';
  if (typeof csp === 'string') return csp;
  return Object.entries(csp)
    .map(([directive, value]) => `${directive} ${Array.isArray(value) ? value.join(' ') : value}`)
    .join('; ');
}

function parseCsp(text) {
  const directives = new Map();
  for (const part of text.split(';')) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const [name, ...values] = trimmed.split(/\s+/);
    directives.set(name.toLowerCase(), values.join(' '));
  }
  return directives;
}

const PRODUCTION_CSP = {
  'default-src': "'self'",
  'script-src': "'self'",
  'style-src': "'self'",
  'img-src': "'self' data:",
  'font-src': "'self'",
  'connect-src': 'ipc: http://ipc.localhost',
  'object-src': "'none'",
  'base-uri': "'none'",
  'frame-ancestors': "'none'",
  'form-action': "'none'"
};

const DEV_CSP = {
  ...PRODUCTION_CSP,
  'style-src': "'self' 'unsafe-inline'",
  'connect-src':
    'ipc: http://ipc.localhost ws://localhost:1420 ws://127.0.0.1:1420 ws://localhost:1421 ws://127.0.0.1:1421'
};

function assertExactPolicy(text, expected, label) {
  const actual = parseCsp(text);
  for (const [name, value] of Object.entries(expected)) {
    assert(
      actual.get(name) === value,
      `${label} ${name} must be "${value}", got: ${actual.get(name) ?? '(missing)'}`
    );
  }

  const unexpected = [...actual.keys()].filter((name) => !Object.hasOwn(expected, name));
  assert(unexpected.length === 0, `${label} has unexpected directive(s): ${unexpected.join(', ')}`);
}

export const checks = [
  makeCheck({
    id: 'static:csp',
    finding: 'F-01',
    owner: 'G2',
    run() {
      const config = readJson('src-tauri/tauri.conf.json');
      const text = cspText(config.app?.security?.csp);
      assert(text, 'app.security.csp is null/empty');
      assertExactPolicy(text, PRODUCTION_CSP, 'production csp');
    }
  }),

  makeCheck({
    id: 'static:csp-dev',
    finding: 'F-01',
    owner: 'G2',
    run() {
      const config = readJson('src-tauri/tauri.conf.json');
      const text = cspText(config.app?.security?.devCsp);
      assert(text, 'app.security.devCsp is null/empty');
      assertExactPolicy(text, DEV_CSP, 'devCsp');
    }
  }),

  makeCheck({
    id: 'static:csp-injection',
    finding: 'F-01',
    owner: 'G2',
    run() {
      const config = readJson('src-tauri/tauri.conf.json');
      const value = config.app?.security?.dangerousDisableAssetCspModification;
      assert(value === undefined || value === false, `dangerousDisableAssetCspModification is ${value}`);
    }
  }),

  makeCheck({
    id: 'static:headers',
    finding: 'F-06',
    owner: 'G2',
    run() {
      const headers = readJson('src-tauri/tauri.conf.json').app?.security?.headers;
      assert(headers, 'app.security.headers is unset');

      const expected = {
        'X-Content-Type-Options': 'nosniff',
        'Cross-Origin-Resource-Policy': 'same-origin',
        'Cross-Origin-Opener-Policy': 'same-origin',
        'Permissions-Policy':
          'camera=(), microphone=(), geolocation=(), payment=(), usb=(), serial=(), hid=()'
      };

      for (const [name, value] of Object.entries(expected)) {
        assert(
          headers[name] === value,
          `${name} is ${String(headers[name])}, expected ${value}`
        );
      }
    }
  }),

  makeCheck({
    id: 'static:freeze-prototype',
    finding: 'F-03',
    owner: 'G2',
    run() {
      const value = readJson('src-tauri/tauri.conf.json').app?.security?.freezePrototype;
      assert(value === true, `freezePrototype is ${String(value)}`);
    }
  }),

  makeCheck({
    id: 'static:config-global-tauri',
    owner: 'G2',
    run() {
      const value = readJson('src-tauri/tauri.conf.json').app?.withGlobalTauri;
      assert(value !== true, 'withGlobalTauri is true');
    }
  })
];
