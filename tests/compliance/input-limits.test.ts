import { describe, expect, it, vi } from 'vitest';
import { defineComponent, h } from 'vue';
import { mount } from '@vue/test-utils';
import { createRouter, createMemoryHistory } from 'vue-router';
import RegisterView from '../../src/components/views/RegisterView.vue';
import ItemField from '../../src/components/ui/ItemField.vue';
import TagList from '../../src/components/ui/TagList.vue';
import {
  MAX_MASTER_PASSWORD_LENGTH,
  MAX_PROFILE_NAME_LENGTH,
  MAX_TAG_LENGTH,
  MAX_TAGS_PER_ITEM
} from '../../src/util/limits';

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }));

const Blank = defineComponent({
  setup() {
    return () => h('div');
  }
});

async function mountRegister() {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component: Blank },
      { path: '/auth/new', component: RegisterView },
      { path: '/all-items', component: Blank }
    ]
  });
  await router.push('/auth/new');
  await router.isReady();
  return mount(RegisterView, { global: { plugins: [router] } });
}

// renderer:input-limits - the form-facing `maxlength` hints use the same
// constants as the trusted layer. The backend remains authoritative.
describe('renderer:input-limits', () => {
  it('applies the profile and master-password limits on the registration form', async () => {
    const wrapper = await mountRegister();

    expect(wrapper.find('input[name="name"]').attributes('maxlength')).toBe(
      String(MAX_PROFILE_NAME_LENGTH)
    );
    expect(wrapper.find('input[name="master_password"]').attributes('maxlength')).toBe(
      String(MAX_MASTER_PASSWORD_LENGTH)
    );
  });

  it('forwards the item-field limit to the real input', () => {
    const wrapper = mount(ItemField, {
      props: { label: 'display name', input: true, modelValue: '', maxlength: 42 }
    });

    expect(wrapper.find('input').attributes('maxlength')).toBe('42');
  });

  it('bounds tag input and hides the add control at the tag count', async () => {
    const editable = mount(TagList, { props: { modelValue: [], editable: true } });
    await editable.find('.add-btn').trigger('click');
    expect(editable.find('.tag-input').attributes('maxlength')).toBe(String(MAX_TAG_LENGTH));

    const full = mount(TagList, {
      props: {
        modelValue: Array.from({ length: MAX_TAGS_PER_ITEM }, (_, i) => `tag-${i}`),
        editable: true
      }
    });
    expect(full.find('.add-btn').exists()).toBe(false);
  });
});
