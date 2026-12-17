import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { checkRtl } from '../../scripts/rtl-check.mjs';

function withFixture(
  files: Record<string, string>,
  run: (root: string) => void
): void {
  const root = mkdtempSync(join(tmpdir(), 'lockr-rtl-check-'));
  try {
    for (const [relativePath, contents] of Object.entries(files)) {
      const fullPath = join(root, relativePath);
      mkdirSync(dirname(fullPath), { recursive: true });
      writeFileSync(fullPath, contents, 'utf8');
    }
    run(root);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

describe('rtl-check physical-property guard', () => {
  it('passes a clean fixture that uses logical properties and ignores comments', () => {
    withFixture(
      {
        'src/style.css': `
          /* margin-left: 1rem; right: 0; */
          :root {
            --font-ui: sans-serif;
          }
          .card {
            margin-inline-start: 1rem;
            padding-inline-end: 2rem;
            border-inline-start: 1px solid currentColor;
            text-align: start;
            inset-block: 0;
            inset-inline: auto 0;
          }
          .centred {
            margin-block: 0;
            margin-inline: auto;
            text-align: center;
          }
        `,
        'src/components/Clean.vue': `
          <template><div class="clean">ok</div></template>
          <style scoped>
            .clean {
              /* padding-left: 2rem; */
              content: "margin-left: 1rem";
              inset-inline-start: 0;
            }
          </style>
        `
      },
      (root) => {
        const result = checkRtl(root);
        expect(result.failures).toEqual([]);
        expect(result.declarationsChecked).toBeGreaterThan(0);
      }
    );
  });

  it('rejects physical directional declarations in CSS and Vue style blocks', () => {
    withFixture(
      {
        'src/style.css': `
          .violations {
            margin-left: 1rem;
            margin-right: 1rem;
            padding-left: 1rem;
            padding-right: 1rem;
            border-left: 1px solid;
            border-right: 1px solid;
            border-left-color: red;
            border-top-left-radius: 1rem;
            border-bottom-right-radius: 1rem;
            text-align: left;
            text-align: right;
            text-align: left !important;
            left: 0;
            right: 1rem;
            float: right;
            clear: left;
            inset: 0 0 0 auto;
            background-image: linear-gradient(to right, red, blue);
          }
        `,
        'src/components/Violations.vue': `
          <template><div /></template>
          <style scoped>
            .nested {
              @supports (text-box-trim: trim-both) {
                margin-left: 0.5rem;
              }
            }
            .plain {
              text-align: right;
              border-bottom-left-radius: 0;
            }
          </style>
        `
      },
      (root) => {
        const { failures } = checkRtl(root);
        const text = failures.join('\n');
        for (const expected of [
          'margin-left',
          'margin-right',
          'padding-left',
          'padding-right',
          'border-left',
          'border-right',
          'border-left-color',
          'border-top-left-radius',
          'border-bottom-right-radius',
          'text-align: left',
          'text-align: right',
          'left',
          'right',
          'float: right',
          'clear: left',
          'inset',
          'linear-gradient(to right',
          'border-bottom-left-radius'
        ]) {
          expect(text).toContain(expected);
        }
        expect(text).toContain('src/style.css:');
        expect(text).toContain('src/components/Violations.vue#style-1:');
      }
    );
  });

  it('allows only the approved physical-only cases', () => {
    withFixture(
      {
        'src/components/layout/Titlebar.vue': `
          <template><nav /></template>
          <style scoped>
            .title-bar--controls-left { padding-left: 4.75rem; }
            .title-bar--controls-right { padding-right: 9.75rem; }
            [dir='rtl'] .title-bar--with-sidebar.title-bar--controls-left { padding-left: 4.75rem; }
            .window-button-container { right: 0.5rem; }
            .window-button-container--macos { right: auto; left: 0; padding-left: 1rem; }
            .unrelated { padding-left: 1rem; }
          </style>
        `,
        'src/components/layout/Sidebar.vue': `
          <template><header /></template>
          <style scoped>
            .logo-container--controls-left { padding-left: 4.75rem; }
            [dir='rtl'] .sidebar:not([data-platform='macos']) .logo-container { padding-right: 9.75rem; }
            .sidebar { padding-left: 1rem; }
          </style>
        `,
        'src/components/views/AuthView.vue': `
          <template><div /></template>
          <style scoped>
            .shield { left: 50%; }
            .shield--wrong { left: 10%; }
          </style>
        `,
        'src/components/views/LoginView.vue': `
          <template><div /></template>
          <style scoped>
            .user-list-wrapper { mask-image: linear-gradient(to right, transparent 0%, black 8%); }
            [dir='rtl'] .user-list-wrapper { mask-image: linear-gradient(to left, transparent 0%, black 8%); }
            .other-mask { mask-image: linear-gradient(to right, transparent 0%, black 8%); }
          </style>
        `
      },
      (root) => {
        const { failures } = checkRtl(root);
        const text = failures.join('\n');

        // Approved physical-only cases must not fail.
        expect(text).not.toContain('.title-bar--controls-left');
        expect(text).not.toContain('.title-bar--controls-right');
        expect(text).not.toContain('.window-button-container');
        expect(text).not.toContain('.logo-container--controls-left');
        expect(text).not.toContain('.user-list-wrapper');
        expect(text).not.toContain('.shield {');

        // Lookalikes outside the allowlisted selectors must still fail.
        expect(failures).toHaveLength(4);
        expect(text).toContain('.unrelated { padding-left: 1rem }');
        expect(text).toContain('.sidebar { padding-left: 1rem }');
        expect(text).toContain('.shield--wrong { left: 10% }');
        expect(text).toContain('.other-mask { mask-image: linear-gradient(to right');
      }
    );
  });

  it('rejects :dir() selectors outside comments', () => {
    withFixture(
      {
        'src/style.css': `
          /* :dir(rtl) is documented here only */
          .ok:dir(rtl) { color: red; }
        `
      },
      (root) => {
        const { failures } = checkRtl(root);
        expect(failures.join('\n')).toContain(':dir()');
      }
    );
  });

  it('passes on the repository and via the CLI', () => {
    const result = checkRtl();
    expect(result.failures).toEqual([]);
    expect(result.allowlisted).toBeGreaterThan(0);

    const output = execFileSync(process.execPath, ['scripts/rtl-check.mjs'], {
      cwd: process.cwd(),
      encoding: 'utf8'
    });
    expect(output).toContain('rtl-check: ok');
  });

  it('exits non-zero for a violating fixture via the CLI', () => {
    withFixture(
      {
        'src/style.css': '.bad { margin-left: 1rem; }'
      },
      (root) => {
        let status = 0;
        let stderr = '';
        try {
          execFileSync(process.execPath, ['scripts/rtl-check.mjs', '--root', root], {
            cwd: process.cwd(),
            encoding: 'utf8',
            stdio: 'pipe'
          });
        } catch (error) {
          const failure = error as { status?: number; stderr?: string };
          status = failure.status ?? 1;
          stderr = String(failure.stderr ?? '');
        }
        expect(status).not.toBe(0);
        expect(stderr).toContain('margin-left');
      }
    );
  });
});
