import { root, walk, readText, matchesInSources, assert, assertNoHits, isCommentLine, linesOf, makeCheck } from './lib.mjs';
import { auditCopy } from '../i18n-copy-audit.mjs';

const sources = walk('src');

const CONSOLE_ALLOWLIST = new Map([
  ['src/seed.ts', 'dev fixture; not bundled'],
  ['src/util/imageUpload.ts', 'error and warning labels only'],
  ['src/composables/useRouterHistory.ts', 'history diagnostic; no secret'],
  ['src/components/ui/IconUpload.vue', 'error label'],
  ['src/components/ui/ItemField.vue', 'error label'],
  ['src/components/views/RegisterView.vue', 'error object; revisited by G8/G9'],
  ['src/types/errors.ts', 'dev-only unknown error code diagnostic; code only']
]);

export const checks = [
  makeCheck({
    id: 'static:source-injection-sinks',
    owner: 'G2',
    run() {
      const hits = matchesInSources(
        sources,
        /v-html|innerHTML|outerHTML|document\.write|insertAdjacentHTML|srcdoc|DOMParser|new Function|eval\(|compile\(/
      );
      assertNoHits(hits, 'HTML/script injection sinks in src/');
    }
  }),

  makeCheck({
    id: 'static:source-inline-style',
    finding: 'F-01',
    owner: 'G2',
    run() {
      const markup = walk('src', ['.vue', '.svg']);
      const hits = matchesInSources(markup, /(^|\s)style\s*=\s*["']/);
      assertNoHits(hits, 'literal inline style attribute in src/ markup');
    }
  }),

  makeCheck({
    id: 'static:source-eval',
    owner: 'G2',
    run() {
      const hits = matchesInSources(sources, /new Function|eval\(/);
      assertNoHits(hits, 'dynamic code execution in src/');
    }
  }),

  makeCheck({
    id: 'static:source-postmessage',
    owner: 'G2',
    run() {
      const hits = matchesInSources(sources, /postMessage|addEventListener\(\s*['"]message/);
      assertNoHits(hits, 'postMessage listeners in src/');
    }
  }),

  makeCheck({
    id: 'static:source-storage',
    owner: 'G2',
    run() {
      // The device-level locale choice is the only browser storage allowed in
      // src/ (lockr.locale in src/i18n/locale.ts); access is wrapped so a
      // disabled/throwing store degrades to detection-only.
      const STORAGE_ALLOWLIST = new Set(['src/i18n/locale.ts']);
      const hits = matchesInSources(
        sources,
        /localStorage|sessionStorage|indexedDB/
      ).filter((hit) => !STORAGE_ALLOWLIST.has(hit.path));
      assertNoHits(hits, 'browser storage use in src/');
    }
  }),

  makeCheck({
    id: 'static:source-navigation',
    owner: 'G2',
    run() {
      const hits = matchesInSources(
        sources,
        /window\.open|target=["']_blank["']|<a[\s>]|:href|:action|formaction/
      );
      assertNoHits(hits, 'navigation sinks in src/');
    }
  }),

  makeCheck({
    id: 'static:source-url-attrs',
    owner: 'G3',
    run() {
      const vueFiles = sources.filter((source) => source.path.endsWith('.vue'));

      for (const source of vueFiles) {
        for (const binding of source.text.matchAll(/:src\s*=\s*["']([^"']*)["']/g)) {
          const index = binding.index ?? 0;
          const tagStart = source.text.lastIndexOf('<', index);
          const tag = tagStart === -1 ? null : source.text.slice(tagStart + 1).match(/^[A-Za-z][\w-]*/);
          assert(
            tag !== null && tag[0].toLowerCase() === 'img',
            `${source.path}: :src binding is not on an <img> (found <${tag ? tag[0] : '?'}>)`
          );
          assert(
            binding[1].includes('safeIconUrl('),
            `${source.path}: :src binding bypasses the safeIconUrl guard (F-09)`
          );
        }
      }

      const hrefHits = matchesInSources(vueFiles, /:href/);
      assertNoHits(hrefHits, ':href bindings in src/');
    }
  }),

  makeCheck({
    id: 'static:source-url-secrets',
    owner: 'G3',
    run() {
      const routeFiles = [
        ...walk('src/router'),
        ...['src/composables/useSearch.ts', 'src/composables/useRouterHistory.ts']
          .filter((path) => {
            try {
              readText(path);
              return true;
            } catch {
              return false;
            }
          })
          .map((path) => ({ path, text: readText(path) }))
      ];
      const hits = matchesInSources(routeFiles, /password|secret|card_number/i);
      assertNoHits(hits, 'secret tokens in router/query code');
    }
  }),

  makeCheck({
    id: 'static:source-zeroization',
    owner: 'G6',
    run() {
      const hits = matchesInSources(sources, /\.fill\(0\)|zeroize\(/);
      assertNoHits(hits, 'false zeroization attempts in src/');
    }
  }),

  makeCheck({
    id: 'static:source-logs',
    owner: 'G9',
    run() {
      for (const source of sources) {
        linesOf(source.text).forEach((line, index) => {
          if (isCommentLine(line) || !line.includes('console.')) return;

          assert(
            CONSOLE_ALLOWLIST.has(source.path),
            `${source.path}:${index + 1}: console call outside the allowlist: ${line.trim()}`
          );

          if (!source.path.endsWith('seed.ts')) {
            assert(
              !/(password|secret|\bvalue\b)/i.test(line),
              `${source.path}:${index + 1}: console call interpolates a secret-like name: ${line.trim()}`
            );
          }
        });
      }
    }
  }),

  makeCheck({
    id: 'static:source-password-inputs',
    owner: 'G4',
    run() {
      for (const path of ['src/components/views/LoginView.vue', 'src/components/views/RegisterView.vue']) {
        assert(
          /type=["']password["']/.test(readText(path)),
          `${path} does not render a type="password" input`
        );
      }
    }
  }),

  makeCheck({
    id: 'static:about-version-source',
    finding: '#154',
    owner: '#154',
    run() {
      // The About modal must report the version the binary was built with.
      // A hardcoded literal would pass a UI check while drifting from
      // `tauri.conf.json`, so pin the API source and reject a baked-in value.
      const path = 'src/components/ui/AboutAppModal.vue';
      const text = readText(path);

      assert(
        /import\s*\{[^}]*\bgetVersion\b[^}]*\}\s*from\s*['"]@tauri-apps\/api\/app['"]/.test(text),
        `${path} does not import getVersion from @tauri-apps/api/app`
      );
      assert(/\bgetVersion\s*\(\s*\)/.test(text), `${path} imports getVersion but never calls it`);
      assert(
        !/Version Beta\s+\d+\.\d+\.\d+/.test(text),
        `${path} hardcodes a version literal; the version must come from getVersion()`
      );
    }
  }),

  makeCheck({
    id: 'static:source-i18n-copy',
    owner: '#173',
    run() {
      const { failures } = auditCopy(root);
      assert(
        failures.length === 0,
        `hardcoded user-facing copy or String(error) stringification in src/:\n` +
          failures.slice(0, 20).map((failure) => `  ${failure}`).join('\n')
      );
    }
  }),

  makeCheck({
    id: 'static:source-upload-accept',
    owner: 'G3',
    run() {
      const upload = readText('src/util/imageUpload.ts');
      assert(
        /ACCEPTED_IMAGE_TYPES\s*=\s*\[[^\]]*'image\/png'[^\]]*'image\/jpeg'[^\]]*'image\/webp'/s.test(upload),
        'the documented input format list is missing'
      );
      assert(
        /MAX_UPLOAD_BYTES\s*=\s*5\s*\*\s*1024\s*\*\s*1024/.test(upload),
        'the 5 MiB input limit is missing'
      );
      assert(
        /input\.accept\s*=\s*ACCEPTED_IMAGE_TYPES\.join\(','\)/.test(upload),
        'the file input accept list does not come from ACCEPTED_IMAGE_TYPES'
      );

      const guard = 'assertUploadAllowed(file)';
      const decode = 'readAsDataURL(file)';
      const guardCount = upload.split(guard).length - 1;
      const decodeCount = upload.split(decode).length - 1;
      assert(guardCount === 1, `expected the upload pipeline to call ${guard}, found ${guardCount}`);
      assert(decodeCount === 1, `expected the upload pipeline to call ${decode}, found ${decodeCount}`);

      // One upload pipeline today; the loop checks each decode site if another
      // pipeline is added.
      let decodeIndex = upload.indexOf(decode);
      while (decodeIndex !== -1) {
        const guardIndex = upload.lastIndexOf(guard, decodeIndex);
        const functionIndex = Math.max(
          upload.lastIndexOf('async function', decodeIndex),
          upload.lastIndexOf('function ', decodeIndex)
        );
        assert(
          guardIndex > functionIndex,
          'the upload pipeline must run the guard before decode (F-21)'
        );
        decodeIndex = upload.indexOf(decode, decodeIndex + 1);
      }
    }
  })
];
