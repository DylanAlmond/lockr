import { readJson, assert, makeCheck } from './lib.mjs';

function cspText(csp) {
  if (!csp) return '';
  if (typeof csp === 'string') return csp;
  return Object.entries(csp)
    .map(([directive, value]) => `${directive} ${Array.isArray(value) ? value.join(' ') : value}`)
    .join('; ');
}

function directive(text, name) {
  const match = text.match(new RegExp(`(?:^|;\\s*)${name}\\s+([^;]+)`, 'i'));
  return match ? match[1].trim() : '';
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

      for (const required of [
        "default-src 'self'",
        "object-src 'none'",
        "base-uri 'none'",
        "frame-ancestors 'none'",
        "form-action 'none'"
      ]) {
        assert(text.includes(required), `missing directive: ${required}`);
      }

      const script = directive(text, 'script-src');
      assert(script, 'script-src missing');
      assert(script === "'self'", `script-src must be exactly 'self', got: ${script}`);

      const style = directive(text, 'style-src');
      assert(style === "'self'", `style-src must be exactly 'self', got: ${style || '(missing)'}`);

      const image = directive(text, 'img-src');
      assert(
        image === "'self' data:",
        `img-src must be "'self' data:", got: ${image || '(missing)'}`
      );

      const font = directive(text, 'font-src');
      assert(font === "'self'", `font-src must be exactly 'self', got: ${font || '(missing)'}`);

      const connect = directive(text, 'connect-src');
      assert(
        connect === 'ipc: http://ipc.localhost',
        `connect-src must be "ipc: http://ipc.localhost", got: ${connect || '(missing)'}`
      );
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

      const script = directive(text, 'script-src');
      assert(script, 'devCsp script-src missing');
      assert(
        !/unsafe-inline|unsafe-eval/i.test(script),
        `devCsp script-src is weaker than production: ${script}`
      );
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
