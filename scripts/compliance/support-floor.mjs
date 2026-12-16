import { assert, exists, makeCheck, readJson, readText, walk } from './lib.mjs';

function parseCss(source) {
  const nestedBlocks = [];
  const declarations = [];
  const frames = [];
  const stack = [];
  let buffer = '';
  let index = 0;

  function recordStatement(text) {
    const trimmed = text.trim();
    if (!trimmed) return;
    const frame = stack[stack.length - 1] ?? null;
    declarations.push({
      text: trimmed,
      ancestors: stack.map((entry) => entry.prelude)
    });
    if (frame) frame.declarations.push(trimmed);
  }

  while (index < source.length) {
    const character = source[index];

    if (character === '/' && source[index + 1] === '*') {
      const end = source.indexOf('*/', index + 2);
      index = end === -1 ? source.length : end + 2;
      continue;
    }

    if (character === '"' || character === "'") {
      const quote = character;
      let cursor = index + 1;
      while (cursor < source.length) {
        if (source[cursor] === '\\') {
          cursor += 2;
          continue;
        }
        if (source[cursor] === quote) {
          cursor += 1;
          break;
        }
        cursor += 1;
      }
      buffer += source.slice(index, cursor);
      index = cursor;
      continue;
    }

    if (character === '{') {
      const prelude = buffer.trim();
      const parent = stack[stack.length - 1] ?? null;
      const isAtRule = prelude.startsWith('@');
      const name = isAtRule
        ? (prelude.match(/^@([\w-]+)/)?.[1] ?? '').toLowerCase()
        : '';
      if (parent && parent.kind === 'rule') {
        nestedBlocks.push({ parent: parent.prelude, prelude });
      }
      const frame = {
        kind: isAtRule ? 'at' : 'rule',
        name,
        prelude,
        declarations: []
      };
      stack.push(frame);
      frames.push(frame);
      buffer = '';
      index += 1;
      continue;
    }

    if (character === '}') {
      recordStatement(buffer);
      buffer = '';
      stack.pop();
      index += 1;
      continue;
    }

    if (character === ';') {
      recordStatement(buffer);
      buffer = '';
      index += 1;
      continue;
    }

    buffer += character;
    index += 1;
  }

  recordStatement(buffer);
  return { nestedBlocks, declarations, frames };
}

const TEXT_BOX_TRIM_GUARD = /^@supports\s*\(\s*text-box-trim\s*:\s*trim-both\s*\)/i;
const CORNER_SHAPE_GUARD = /^@supports\s*\(\s*corner-shape\s*:\s*squircle\s*\)/i;

function hasProperty(declaration, property) {
  return new RegExp(`(?:^|[;\\s])${property}\\s*:`, 'i').test(declaration);
}

function isGuarded(declaration, guardPattern) {
  return declaration.ancestors.some(
    (prelude) => prelude.startsWith('@supports') && guardPattern.test(prelude)
  );
}

function assertCssRules(label, source) {
  assert(!/:dir\s*\(/i.test(source), `${label} uses :dir(), which is outside the support floor`);

  const parsed = parseCss(source);

  for (const declaration of parsed.declarations) {
    if (hasProperty(declaration.text, 'text-box-trim')) {
      assert(
        isGuarded(declaration, TEXT_BOX_TRIM_GUARD),
        `${label}: text-box-trim is not inside @supports (text-box-trim: trim-both)`
      );
    }
    if (hasProperty(declaration.text, 'corner-shape')) {
      assert(
        isGuarded(declaration, CORNER_SHAPE_GUARD),
        `${label}: corner-shape is not inside @supports (corner-shape: squircle)`
      );
    }
  }

  for (const frame of parsed.frames) {
    if (frame.kind !== 'rule') continue;
    let hasVhFallback = false;
    for (const declaration of frame.declarations) {
      const height = declaration.match(/^height\s*:\s*([^;]+)$/i);
      if (!height) continue;
      const value = height[1].trim();
      if (/\b100vh\b/i.test(value)) {
        hasVhFallback = true;
      }
      if (/\b100dvh\b/i.test(value)) {
        assert(
          hasVhFallback,
          `${label}: ${frame.prelude} has height: 100dvh without a preceding height: 100vh fallback`
        );
      }
    }
  }

  return parsed;
}

function sourceStyles() {
  const files = walk('src', ['.vue', '.css']);
  const styles = [];
  for (const file of files) {
    if (file.path.endsWith('.css')) {
      styles.push({ path: file.path, css: file.text });
      continue;
    }
    let index = 0;
    for (const match of file.text.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)) {
      index += 1;
      styles.push({ path: `${file.path}#style-${index}`, css: match[1] });
    }
  }
  return styles;
}

function distCssFiles() {
  assert(exists('dist'), 'dist/ is missing — run `yarn build` before `yarn test:compliance`');
  const files = walk('dist', ['.css']);
  assert(files.length > 0, 'dist/ contains no CSS files — run `yarn build` first');
  return files;
}

export const checks = [
  makeCheck({
    id: 'static:support-floor-macos',
    owner: '#160',
    run() {
      const config = readJson('src-tauri/tauri.conf.json');
      const minimum = config.bundle?.macOS?.minimumSystemVersion;
      assert(
        minimum === '14.0',
        `bundle.macOS.minimumSystemVersion must be "14.0" (macOS 14 Sonoma), got: ${JSON.stringify(minimum)}`
      );
    }
  }),

  makeCheck({
    id: 'static:support-floor-css-config',
    owner: '#160',
    run() {
      const config = readText('vite.config.ts');
      assert(
        /transformer\s*:\s*['"]lightningcss['"]/.test(config),
        "vite.config.ts does not set css.transformer: 'lightningcss'"
      );
      assert(
        /browserslist\s*\(/.test(config) && /browserslistToTargets\s*\(/.test(config),
        'vite.config.ts does not derive Lightning CSS targets from browserslist'
      );
      assert(
        /safari\s*>=\s*15\.4/.test(config),
        'vite.config.ts lacks the Safari 15.4 support-floor target'
      );
      assert(
        /chrome\s*>=\s*105/.test(config),
        'vite.config.ts lacks the Chromium 105 support-floor target'
      );
    }
  }),

  makeCheck({
    id: 'static:support-floor-css-source',
    owner: '#160',
    run() {
      for (const style of sourceStyles()) {
        assertCssRules(style.path, style.css);
      }
    }
  }),

  makeCheck({
    id: 'static:support-floor-css-bundle',
    owner: '#160',
    run() {
      for (const file of distCssFiles()) {
        const parsed = assertCssRules(file.path, file.text);
        assert(
          parsed.nestedBlocks.length === 0,
          `${file.path} still contains nested CSS rule(s): ` +
            parsed.nestedBlocks
              .slice(0, 3)
              .map((block) => `${block.parent} { ${block.prelude} { ... } }`)
              .join('; ')
        );
      }

      const allCss = distCssFiles()
        .map((file) => file.text)
        .join('\n');
      assert(/:has\s*\(/.test(allCss), 'built CSS no longer contains :has(), the hard CSS floor');
    }
  }),

  makeCheck({
    id: 'static:support-floor-linux-gate',
    owner: '#160',
    run() {
      const gate = readText('src/support-gate.ts');
      assert(
        gate.includes("CSS.supports('selector(:has(*))')"),
        'src/support-gate.ts does not probe CSS.supports(\'selector(:has(*))\')'
      );
      assert(
        /renderUnsupportedScreen/.test(gate),
        'src/support-gate.ts does not render the static unsupported screen'
      );
      assert(
        !/@tauri-apps|invoke\s*\(|localStorage|sessionStorage|indexedDB/.test(gate),
        'src/support-gate.ts must not touch Tauri IPC or browser storage'
      );

      const bootSource = readText('src/boot.ts');
      assert(
        /shouldBlockBoot/.test(bootSource),
        'src/boot.ts does not check the support gate'
      );
      assert(
        /import\(\s*['"]\.\/app['"]\s*\)/.test(bootSource),
        'src/boot.ts does not load the Vue app chunk dynamically after the gate'
      );

      const main = readText('src/main.ts');
      assert(
        /import\s*\{\s*boot\s*\}\s*from\s*['"]\.\/boot['"]/.test(main),
        'src/main.ts does not start through boot()'
      );
      assert(/boot\s*\(\s*\)/.test(main), 'src/main.ts does not call boot()');
      assert(
        !/createApp|App\.vue|\.mount\s*\(/.test(main),
        'src/main.ts mounts Vue directly, bypassing the pre-mount support gate'
      );

      const app = readText('src/app.ts');
      assert(
        /createApp\s*\(\s*App\s*\)/.test(app) && /\.mount\s*\(\s*['"]#app['"]\s*\)/.test(app),
        'src/app.ts does not mount the Vue app into #app'
      );
    }
  }),

  makeCheck({
    id: 'static:support-floor-docs',
    owner: '#160',
    run() {
      const platformSupport = readText('docs/platform-support.md');
      for (const required of [
        'macOS 14 Sonoma',
        'Windows 10 22H2',
        'Ubuntu 22.04',
        'WebKitGTK 2.36',
        'minimumSystemVersion',
        ':has()',
        'Native E2E',
        'Oldest-platform release checklist'
      ]) {
        assert(
          platformSupport.includes(required),
          `docs/platform-support.md does not record ${JSON.stringify(required)}`
        );
      }

      const readme = readText('README.md');
      assert(
        /\|\s*Platform\s*\|\s*Minimum\b/.test(readme),
        'README.md has no requirements table'
      );
      for (const required of [
        'macOS 14 Sonoma',
        'Windows 10 22H2',
        'Ubuntu 22.04',
        'WebKitGTK 2.36'
      ]) {
        assert(
          readme.includes(required),
          `README.md requirements table does not mention ${JSON.stringify(required)}`
        );
      }
    }
  })
];
