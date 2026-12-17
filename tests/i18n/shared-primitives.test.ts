import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { computed, defineComponent, h, nextTick } from 'vue';
import { parse } from '@vue/compiler-dom';
import AlertModal from '../../src/components/ui/AlertModal.vue';
import AboutAppModal from '../../src/components/ui/AboutAppModal.vue';
import ColorPicker from '../../src/components/ui/ColorPicker.vue';
import DeleteVaultModal from '../../src/components/ui/DeleteVaultModal.vue';
import IconUpload from '../../src/components/ui/IconUpload.vue';
import Input from '../../src/components/ui/Input.vue';
import ItemField from '../../src/components/ui/ItemField.vue';
import MoveItemModal from '../../src/components/ui/MoveItemModal.vue';
import NewItemModal from '../../src/components/ui/NewItemModal.vue';
import Select from '../../src/components/ui/Select.vue';
import TagList from '../../src/components/ui/TagList.vue';
import VaultModal from '../../src/components/ui/VaultModal.vue';
import {
  aboutMessages,
  actionMessages,
  clearStoredLocale,
  colorMessages,
  commonMessages,
  fieldMessages,
  isolate,
  itemsMessages,
  kindMessages,
  modalMessages,
  navMessages,
  setLocale,
  strengthMessages,
  t
} from '../../src/i18n';

vi.mock('vue-router', () => ({
  useRoute: () => ({ name: 'all-items', params: {}, query: {} }),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), forward: vi.fn() })
}));

vi.mock('@tauri-apps/api/app', () => ({
  getVersion: vi.fn(async () => '0.1.0')
}));

vi.mock('@tauri-apps/api/core', () => ({
  invoke: vi.fn(async () => [])
}));

vi.mock('../../src/assets/logo.svg', () => ({
  default: { name: 'LogoStub', render: () => null }
}));

async function settle() {
  await flushPromises();
  await nextTick();
}

beforeEach(async () => {
  clearStoredLocale();
  await setLocale('en-GB');
});

afterEach(async () => {
  await setLocale('en-GB');
  await nextTick();
  clearStoredLocale();
});

describe('shared descriptor modules', () => {
  it('exposes the planned shared keys and argument contracts', () => {
    expect(commonMessages.probe.id).toBe('common.probe');
    expect(commonMessages.cancel.id).toBe('common.action.cancel');
    expect(commonMessages.save.id).toBe('common.action.save');
    expect(commonMessages.noValue.id).toBe('common.state.noValue');

    expect(navMessages.allItems.id).toBe('nav.allItems');
    expect(navMessages.favourites.id).toBe('nav.favourites');
    expect(navMessages.recentlyAccessed.id).toBe('nav.recentlyAccessed');
    expect(navMessages.back.id).toBe('nav.back');
    expect(navMessages.forward.id).toBe('nav.forward');

    expect(itemsMessages.sortDateUpdated.id).toBe('items.sort.dateUpdated');
    expect(itemsMessages.emptyFirstRun.id).toBe('items.empty.firstRun');

    expect(kindMessages.accountName.id).toBe('kind.account.name');
    expect(kindMessages.accountDescription.id).toBe('kind.account.description');
    expect(kindMessages.cardName.id).toBe('kind.card.name');
    expect(kindMessages.noteName.id).toBe('kind.note.name');
    expect(kindMessages.identityName.id).toBe('kind.identity.name');

    expect(fieldMessages.username.id).toBe('field.username');
    expect(fieldMessages.cardNumber.id).toBe('field.cardNumber');

    expect(actionMessages.copyField.id).toBe('action.copyField');
    expect(actionMessages.revealField.id).toBe('action.revealField');
    expect(actionMessages.toggleFieldVisibility.id).toBe('action.toggleFieldVisibility');

    expect(modalMessages.deleteTitle.id).toBe('modal.delete.title');
    expect(actionMessages.deleteKind.id).toBe('action.deleteKind');
    expect(modalMessages.confirmPrompt.id).toBe('modal.confirmPrompt');
    expect(aboutMessages.version.id).toBe('about.version');
    expect(aboutMessages.description.id).toBe('about.description');
    expect(aboutMessages.copyright.id).toBe('about.copyright');

    expect(colorMessages.violet.id).toBe('color.violet');
    expect(strengthMessages.veryWeak.id).toBe('strength.veryWeak');

    expect(t(actionMessages.copyField, { field: t(fieldMessages.username) })).toBe(
      'Copy username'
    );
    expect(t(modalMessages.deleteTitle, { name: 'Vault' })).toBe('Delete "Vault"');
    expect(t(itemsMessages.cardEndingIn, { last4: '1234' })).toBe('ending in 1234');
  });

  it('has every descriptor in the generated English catalogue and labels critical keys', () => {
    const catalogue = JSON.parse(
      readFileSync(join(process.cwd(), 'src/i18n/locales/en-GB.json'), 'utf8')
    ) as Record<string, string>;

    const descriptors = {
      ...commonMessages,
      ...navMessages,
      ...itemsMessages,
      ...kindMessages,
      ...fieldMessages,
      ...actionMessages,
      ...modalMessages,
      ...aboutMessages,
      ...colorMessages,
      ...strengthMessages
    };

    for (const descriptor of Object.values(descriptors)) {
      expect(catalogue[descriptor.id]).toBe(descriptor.defaultMessage);
    }

    expect(actionMessages.copyField.description.startsWith('CRITICAL:')).toBe(true);
    expect(actionMessages.revealField.description.startsWith('CRITICAL:')).toBe(true);
    expect(actionMessages.deleteKind.description.startsWith('CRITICAL:')).toBe(true);
    expect(modalMessages.deleteTitle.description.startsWith('CRITICAL:')).toBe(true);
  });

  it('consolidates Cancel, Save, No Value, kind names and field labels', () => {
    const messages = JSON.parse(
      readFileSync(join(process.cwd(), 'src/i18n/locales/en-GB.json'), 'utf8')
    ) as Record<string, string>;
    const values = Object.values(messages);

    for (const consolidated of [
      'Cancel',
      'Save',
      'No Value',
      'Close',
      'New Item',
      'New Vault',
      'Edit Vault',
      'No account found.',
      'No card found.',
      'No identity found.',
      'No note found.',
      'Last edited {date}',
      'Delete "{name}"',
      'Delete {kind}'
    ]) {
      expect(values.filter((value) => value === consolidated)).toHaveLength(1);
    }
    for (const kindName of ['Account', 'Card', 'Note', 'Identity']) {
      expect(values.filter((value) => value === kindName)).toHaveLength(1);
    }
    for (const fieldLabel of [
      'username',
      'email',
      'password',
      'full name',
      'card number',
      'security code',
      'pin',
      'tags'
    ]) {
      expect(values.filter((value) => value === fieldLabel)).toHaveLength(1);
    }
  });
});

describe('migrated shared UI primitives render from descriptors', () => {
  it('renders About copy and switches live', async () => {
    const wrapper = mount(AboutAppModal);
    await settle();

    expect(wrapper.get('.version').text()).toBe(`Version Beta ${isolate('0.1.0')}`);
    expect(wrapper.get('.copyright').text()).toBe(
      `© ${new Date().getFullYear()} Dylan Almond`
    );
    expect(wrapper.text()).toContain('A desktop application built with');
    expect(wrapper.find('main strong').text()).toBe('Tauri');
    expect(wrapper.get('button').text()).toBe('Close');

    await setLocale('en-XA');
    await nextTick();
    expect(wrapper.get('.version').text()).toContain('[!!');
    expect(wrapper.get('.copyright').text()).toContain('[!!');
    expect(wrapper.find('main strong').text()).not.toBe('Tauri');
    expect(wrapper.find('main strong').exists()).toBe(true);
    expect(wrapper.get('button').text()).toContain('[!!');
    expect(wrapper.get('.copyright').text()).toContain(String(new Date().getFullYear()));
  });

  it('renders AlertModal labels, rich confirmation prompt and fallbacks', async () => {
    const wrapper = mount(AlertModal, {
      props: { title: 'Title', message: 'Message', confirmationValue: 'Ada' }
    });

    expect(wrapper.get('label').text()).toBe('Type Ada to confirm');
    expect(wrapper.get('label strong').text()).toBe('Ada');
    expect(wrapper.findAll('footer button').map((button) => button.text())).toEqual([
      'Cancel',
      'Confirm'
    ]);

    await setLocale('en-XA');
    await nextTick();
    expect(wrapper.get('label').text()).toContain('[!!');
    expect(wrapper.get('label strong').text()).toBe('Ada');
    expect(wrapper.findAll('footer button').map((button) => button.text())).toEqual([
      t(commonMessages.cancel),
      t(commonMessages.confirm)
    ]);
  });

  it('uses field and action descriptors for ItemField copy and empty state', async () => {
    const Host = defineComponent({
      setup() {
        const label = computed(() => t(fieldMessages.username));
        return () =>
          h(ItemField, {
            label: label.value,
            displayValue: null,
            canCopy: true
          });
      }
    });
    const wrapper = mount(Host);

    expect(wrapper.get('h2').text()).toBe('username');
    expect(wrapper.text()).toContain('No Value');
    expect(wrapper.get('button').attributes('aria-label')).toBe(
      `Copy ${isolate('username')}`
    );

    await setLocale('en-XA');
    await nextTick();
    expect(wrapper.get('h2').text()).toContain('[!!');
    expect(wrapper.text()).toContain('[!!');
    expect(wrapper.get('button').attributes('aria-label')).toContain('[!!');
    expect(wrapper.get('button').attributes('aria-label')).not.toBe('Copy username');
    expect(wrapper.get('button').attributes('aria-label')).toContain(
      t(fieldMessages.username)
    );
  });

  it('localizes Input password reveal labels using field interpolation', async () => {
    const wrapper = mount(Input, {
      props: { type: 'password', modelValue: 'secret' }
    });
    const button = wrapper.get('button');

    expect(button.attributes('aria-label')).toBe(`Show ${isolate('password')}`);

    await setLocale('en-XA');
    await nextTick();
    expect(button.attributes('aria-label')).toContain('[!!');
    expect(button.attributes('aria-label')).toBe(
      t(actionMessages.revealField, { field: isolate(t(fieldMessages.password)) })
    );

    await setLocale('en-GB');
    await nextTick();
    await button.trigger('click');
    await settle();
    expect(button.attributes('aria-label')).toBe(`Hide ${isolate('password')}`);
  });

  it('localizes ColorPicker default label and colour swatch names', async () => {
    const wrapper = mount(ColorPicker, { props: { modelValue: '#6240BF' } });

    expect(wrapper.get('h3').text()).toBe('color');
    expect(wrapper.findAll('.color-swatch')[0]?.attributes('aria-label')).toBe('Violet');

    await setLocale('en-XA');
    await nextTick();
    expect(wrapper.get('h3').text()).toContain('[!!');
    expect(wrapper.findAll('.color-swatch')[0]?.attributes('aria-label')).toContain('[!!');
    expect(wrapper.findAll('.color-swatch')[0]?.attributes('aria-label')).not.toBe('Violet');
  });

  it('localizes TagList empty state, placeholders and action labels', async () => {
    const empty = mount(TagList, { props: { modelValue: [], editable: false } });
    expect(empty.get('.empty').text()).toBe('No tags.');

    const editable = mount(TagList, { props: { modelValue: ['work'], editable: true } });
    expect(editable.get('.remove-btn').attributes('aria-label')).toBe('Remove tag');
    expect(editable.get('.add-btn').attributes('aria-label')).toBe('Add tag');

    await editable.get('.add-btn').trigger('click');
    await nextTick();
    expect(editable.get('.tag-input').attributes('placeholder')).toBe('Tag name...');

    await setLocale('en-XA');
    await nextTick();
    expect(empty.get('.empty').text()).toContain('[!!');
    expect(editable.get('.remove-btn').attributes('aria-label')).toContain('[!!');
    expect(editable.get('.tag-input').attributes('placeholder')).toContain('[!!');
  });

  it('localizes Select default placeholder and IconUpload default accessible name', async () => {
    const select = mount(Select, { props: { options: [] } });
    expect(select.get('.select-trigger__label').text()).toBe('Select an option');

    const upload = mount(IconUpload, { props: { fallbackText: 'A' } });
    expect(upload.get('[role="button"]').attributes('aria-label')).toBe(
      'Click to upload image'
    );

    await setLocale('en-XA');
    await nextTick();
    expect(select.get('.select-trigger__label').text()).toContain('[!!');
    expect(upload.get('[role="button"]').attributes('aria-label')).toContain('[!!');
  });
});

describe('migrated shared modals render from descriptors', () => {
  it('renders VaultModal create/edit titles, field labels and actions', async () => {
    const create = mount(VaultModal, { props: { vault: null } });
    expect(create.get('h2').text()).toBe('New Vault');
    expect(create.get('.field-meta h2').text()).toBe('name');
    expect(create.get('input').attributes('placeholder')).toBe('Vault Name');
    expect(create.findAll('footer button').map((button) => button.text())).toEqual([
      'Cancel',
      'Create'
    ]);

    const edit = mount(VaultModal, {
      props: { vault: { id: 'v1', name: 'Personal', color: '#6240BF' } }
    });
    expect(edit.get('h2').text()).toBe('Edit Vault');
    expect(edit.findAll('footer button').map((button) => button.text())).toEqual([
      'Cancel',
      'Save'
    ]);

    await setLocale('en-XA');
    await nextTick();
    expect(create.get('h2').text()).toContain('[!!');
    expect(create.get('input').attributes('placeholder')).toContain('[!!');
    expect(edit.get('h2').text()).toContain('[!!');
  });

  it('renders DeleteVaultModal title interpolation, copy and actions', async () => {
    const wrapper = mount(DeleteVaultModal, {
      props: { vault: { id: 'v1', name: 'Personal', color: '#6240BF' } }
    });

    expect(wrapper.get('h2').text()).toBe(`Delete "${isolate('Personal')}"`);
    expect(wrapper.text()).toContain('Master password');
    expect(wrapper.findAll('footer button').map((button) => button.text())).toEqual([
      'Cancel',
      'Delete'
    ]);

    await setLocale('en-XA');
    await nextTick();
    expect(wrapper.get('h2').text()).toContain('Personal');
    expect(wrapper.get('h2').text()).toContain('[!!');
    expect(wrapper.findAll('footer button').map((button) => button.text())).toEqual([
      t(commonMessages.cancel),
      t(commonMessages.delete)
    ]);
  });

  it('renders MoveItemModal title, item interpolation and empty hint', async () => {
    const wrapper = mount(MoveItemModal);
    await settle();

    expect(wrapper.get('h2').text()).toBe('Move to Vault');
    expect(wrapper.get('.description').text()).toBe(
      'Choose a vault to move this item to.'
    );
    expect(wrapper.get('.select-section h2').text()).toBe('vault');
    expect(wrapper.get('.empty-hint').text()).toBe(
      'No other unlocked vaults available to move this item to.'
    );
    expect(wrapper.findAll('footer button').map((button) => button.text())).toEqual([
      'Cancel',
      'Move'
    ]);

    await setLocale('en-XA');
    await nextTick();
    expect(wrapper.get('h2').text()).toContain('[!!');
    expect(wrapper.get('.description').text()).toContain('[!!');
    expect(wrapper.get('.empty-hint').text()).toContain('[!!');
  });

  it('renders NewItemModal title, kind names/descriptions and Cancel', async () => {
    const wrapper = mount(NewItemModal);

    expect(wrapper.get('h2').text()).toBe('New Item');
    expect(wrapper.findAll('.type-label').map((node) => node.text())).toEqual([
      'Account',
      'Card',
      'Note',
      'Identity'
    ]);
    expect(wrapper.findAll('.type-description').map((node) => node.text())).toEqual([
      'Logins, emails, passwords',
      'Bank Cards, Credit Cards',
      'Plain note with a body',
      'Names, addresses, contacts'
    ]);
    expect(wrapper.get('footer button').text()).toBe('Cancel');

    await setLocale('en-XA');
    await nextTick();
    expect(wrapper.get('h2').text()).toContain('[!!');
    expect(wrapper.findAll('.type-label').map((node) => node.text())).toEqual([
      t(kindMessages.accountName),
      t(kindMessages.cardName),
      t(kindMessages.noteName),
      t(kindMessages.identityName)
    ]);
  });
});

describe('migrated shared files have no hardcoded user-facing copy', () => {
  const migratedFiles = [
    'src/components/layout/AppLayout.vue',
    'src/components/layout/Sidebar.vue',
    'src/components/layout/Titlebar.vue',
    'src/components/panel/ItemList.vue',
    'src/components/ui/AboutAppModal.vue',
    'src/components/ui/AlertModal.vue',
    'src/components/ui/ColorPicker.vue',
    'src/components/ui/DeleteVaultModal.vue',
    'src/components/ui/IconUpload.vue',
    'src/components/ui/Input.vue',
    'src/components/ui/ItemField.vue',
    'src/components/ui/MoveItemModal.vue',
    'src/components/ui/NewItemModal.vue',
    'src/components/ui/Select.vue',
    'src/components/ui/TagList.vue',
    'src/components/ui/VaultModal.vue'
  ];

  function walk(node: any, visit: (node: any) => void) {
    visit(node);
    if (Array.isArray(node.children)) {
      for (const child of node.children) walk(child, visit);
    }
  }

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
              throw new Error(
                `${relative} has hardcoded ${name}: ${JSON.stringify(value)}`
              );
            }
          }
        }
      });
    }
  });

  it('has no known hardcoded script-side copy in migrated files', () => {
    const forbidden = [
      'New Vault',
      'New Item',
      'All Items',
      'Favourites',
      'Recently Accessed',
      'My Vaults',
      'Vault Options',
      'Edit Vault',
      'Delete Vault',
      'No User',
      'Untitled',
      'ending in',
      'Date Updated',
      'Alphabetical',
      'Oldest First',
      'Newest First',
      'No items found',
      'Add your first item to get started.',
      'Could not delete this vault',
      'Choose a vault to move',
      'No other unlocked vaults',
      'Move to Vault',
      'Click to upload image',
      'Select an option',
      'Tag name...',
      'No tags.',
      'Remove tag',
      'Add tag',
      'Violet',
      'Very Weak',
      'Version Beta',
      'A desktop application built with',
      'Hide details',
      'Show details',
      'Search...'
    ];
    for (const relative of migratedFiles) {
      const source = readFileSync(join(process.cwd(), relative), 'utf8');
      for (const copy of forbidden) {
        if (source.includes(`'${copy}'`) || source.includes(`"${copy}"`) || source.includes(`>${copy}<`)) {
          throw new Error(`${relative} still contains hardcoded copy: ${copy}`);
        }
      }
    }
  });
});
