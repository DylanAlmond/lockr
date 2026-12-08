import { describe, expect, it } from 'vitest';
import { mount } from '@vue/test-utils';
import { defineComponent, h } from 'vue';

// Proves the renderer harness itself: vitest + jsdom + @vue/test-utils can
// mount a component. Behavioural checks land with their group.
describe('compliance harness', () => {
  it('mounts a Vue component under jsdom', () => {
    const Probe = defineComponent({
      setup() {
        return () => h('p', { id: 'probe' }, 'compliance');
      }
    });

    const wrapper = mount(Probe);
    expect(wrapper.get('#probe').text()).toBe('compliance');
  });
});
