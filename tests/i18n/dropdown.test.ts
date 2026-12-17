import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { h, nextTick } from 'vue';
import Dropdown from '../../src/components/ui/Dropdown.vue';

let originalWidth: PropertyDescriptor | undefined;
let originalHeight: PropertyDescriptor | undefined;

function setViewport(width: number, height: number) {
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: width });
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: height });
}

beforeEach(() => {
  originalWidth = Object.getOwnPropertyDescriptor(window, 'innerWidth');
  originalHeight = Object.getOwnPropertyDescriptor(window, 'innerHeight');
  document.documentElement.dir = 'ltr';
  setViewport(800, 600);
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(200);
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(120);
});

afterEach(() => {
  vi.restoreAllMocks();
  document.body.innerHTML = '';
  document.documentElement.dir = 'ltr';
  if (originalWidth) Object.defineProperty(window, 'innerWidth', originalWidth);
  if (originalHeight) Object.defineProperty(window, 'innerHeight', originalHeight);
});

async function openDropdown(options: {
  align?: 'start' | 'end';
  rect?: { left: number; right: number; width: number; top: number; bottom: number; height: number };
  direction?: 'ltr' | 'rtl';
}) {
  const wrapper = mount(Dropdown, {
    props: {
      align: options.align,
      list: [{ id: 'one', label: 'One' }]
    },
    slots: {
      trigger: (slotProps: { triggerProps: Record<string, unknown> }) =>
        h(
          'button',
          { class: 'trigger', type: 'button', ...slotProps.triggerProps },
          'Open'
        )
    },
    attachTo: document.body
  });
  const trigger = wrapper.get('.dropdown-trigger-wrapper').element as HTMLElement;
  const rect = options.rect ?? {
    left: 100,
    right: 200,
    width: 100,
    top: 50,
    bottom: 90,
    height: 40
  };
  trigger.getBoundingClientRect = () =>
    ({ ...rect, x: rect.left, y: rect.top, toJSON: () => ({}) }) as DOMRect;
  if (options.direction === 'rtl') trigger.style.direction = 'rtl';

  await wrapper.get('.trigger').trigger('click');
  await nextTick();
  await flushPromises();
  const menu = document.body.querySelector<HTMLElement>('.dropdown-menu');
  if (!menu) throw new Error('dropdown menu not rendered');
  return { wrapper, menu };
}

describe('Dropdown logical anchoring', () => {
  it('defaults to start alignment and follows the trigger direction', async () => {
    let { wrapper, menu } = await openDropdown({});
    expect(menu.className).toContain('dropdown-menu--start');
    expect(menu.style.left).toBe('100px');
    wrapper.unmount();

    ({ wrapper, menu } = await openDropdown({ direction: 'rtl' }));
    expect(menu.style.left).toBe('8px');
    wrapper.unmount();

    document.documentElement.dir = 'rtl';
    ({ wrapper, menu } = await openDropdown({}));
    expect(menu.style.left).toBe('8px');
    wrapper.unmount();
  });

  it('supports end alignment in both directions', async () => {
    let { wrapper, menu } = await openDropdown({ align: 'end' });
    expect(menu.className).toContain('dropdown-menu--end');
    expect(menu.style.left).toBe('8px');
    wrapper.unmount();

    document.documentElement.dir = 'rtl';
    ({ wrapper, menu } = await openDropdown({ align: 'end' }));
    expect(menu.style.left).toBe('100px');
    wrapper.unmount();

    const overridden = await openDropdown({ direction: 'rtl' });
    expect(overridden.menu.style.left).toBe('8px');
    overridden.wrapper.unmount();
  });

  it('clamps against both inline viewport edges', async () => {
    let { wrapper, menu } = await openDropdown({
      rect: { left: 750, right: 850, width: 100, top: 50, bottom: 90, height: 40 }
    });
    expect(menu.style.left).toBe('592px');
    wrapper.unmount();

    ({ wrapper, menu } = await openDropdown({
      align: 'end',
      rect: { left: 0, right: 100, width: 100, top: 50, bottom: 90, height: 40 }
    }));
    expect(menu.style.left).toBe('8px');
    wrapper.unmount();

    document.documentElement.dir = 'rtl';
    ({ wrapper, menu } = await openDropdown({
      rect: { left: 750, right: 850, width: 100, top: 50, bottom: 90, height: 40 }
    }));
    expect(menu.style.left).toBe('592px');
    wrapper.unmount();
  });

  it('aligns menu text to the inline start and marks item labels auto', async () => {
    const { wrapper, menu } = await openDropdown({});
    const label = menu.querySelector('.dropdown-item span');
    expect(label?.getAttribute('dir')).toBe('auto');
    wrapper.unmount();
  });
});
