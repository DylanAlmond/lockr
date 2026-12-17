import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parse } from '@vue/compiler-dom';

const migratedFiles = [
  'src/components/views/AuthView.vue',
  'src/components/views/LoginView.vue',
  'src/components/views/RegisterView.vue',
  'src/components/views/SettingsView.vue',
  'src/components/ui/AboutAppModal.vue',
  'src/components/ui/LocaleSwitcher.vue'
];

const forbiddenCopy = [
  'Change language',
  'Back',
  'Enter your master password...',
  'Loading...',
  'Try again in',
  'Unlock',
  'New User',
  'User icon',
  'Enter a new user name...',
  'Enter a new master password...',
  'Master password rules',
  'Strength:',
  'Creating...',
  'Create & Unlock',
  'Profile',
  'Click to upload profile picture',
  'Your name',
  'Save Changes',
  'Saving…',
  'Vault Data',
  'Import or export your vaults. Coming soon.',
  'Coming soon',
  'Import Vaults',
  'Export Vaults',
  'Danger Zone',
  "Permanently delete your account from this device. This can't be undone.",
  'Delete Account',
  "Are you sure you want to continue? This will permanently delete your account profile from this device. This can't be undone.",
  'Delete',
  'Language',
  'Beta'
];

function walk(node: any, visit: (node: any) => void) {
  visit(node);
  if (Array.isArray(node.children)) {
    for (const child of node.children) walk(child, visit);
  }
}

describe('migrated auth and settings surfaces have no hardcoded copy', () => {
  it('has no static template text or text attributes outside descriptors', () => {
    for (const relative of migratedFiles) {
      const source = readFileSync(join(process.cwd(), relative), 'utf8');
      const start = source.indexOf('<template>');
      const end = source.lastIndexOf('</template>');
      expect(start).toBeGreaterThanOrEqual(0);
      expect(end).toBeGreaterThan(start);
      const template = source.slice(start + '<template>'.length, end);
      const ast = parse(template);

      walk(ast, (node) => {
        if (node.type === 2) {
          const text = String(node.content ?? '').trim();
          if (/[A-Za-z]/.test(text) && !text.includes('{{')) {
            throw new Error(`${relative} has static template text: ${JSON.stringify(text)}`);
          }
        }
        if (node.type === 1 && Array.isArray(node.props)) {
          for (const prop of node.props) {
            if (prop.type !== 6) continue;
            const name = String(prop.name);
            const value = String(prop.value?.content ?? '').trim();
            if (!value) continue;
            if (
              ['aria-label', 'placeholder', 'title', 'alt', 'label'].includes(name) &&
              /[A-Za-z]/.test(value)
            ) {
              throw new Error(`${relative} has hardcoded ${name}: ${JSON.stringify(value)}`);
            }
          }
        }
      });
    }
  });

  it('has no known hardcoded script-side copy in migrated surfaces', () => {
    for (const relative of migratedFiles) {
      const source = readFileSync(join(process.cwd(), relative), 'utf8');
      for (const copy of forbiddenCopy) {
        if (
          source.includes(`'${copy}'`) ||
          source.includes(`"${copy}"`) ||
          source.includes(`>${copy}<`)
        ) {
          throw new Error(`${relative} still contains hardcoded copy: ${copy}`);
        }
      }
    }
  });
});
