import { describe, expect, it } from 'vitest';
import { mount } from '@vue/test-utils';
import IconUpload from '../../src/components/ui/IconUpload.vue';
import { safeIconUrl } from '../../src/util/safeIcon';

// renderer:icon-scheme - the shared frontend guard is the only path from a
// backend string to an <img :src>.
describe('renderer:icon-scheme', () => {
  const png = 'data:image/png;base64,iVBORw0KGgo=';

  it('passes a decodable PNG data URL through unchanged', () => {
    expect(safeIconUrl(png)).toBe(png);
  });

  it('passes a WebP data URL and an app-relative path through unchanged', () => {
    const webp = 'data:image/webp;base64,UklGRgAAAABXRUJQ';
    expect(safeIconUrl(webp)).toBe(webp);
    expect(safeIconUrl('/icons/github.png')).toBe('/icons/github.png');
  });

  it('rejects remote, script, protocol-relative and UNC values', () => {
    for (const value of [
      'https://attacker.example/x.png',
      'http://attacker.example/x.png',
      'javascript:alert(1)',
      'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=',
      '//attacker.example/x.png',
      '\\\\attacker\\share\\x.png',
      '/icons/../../secret.png',
      'icons/github.png',
      ''
    ]) {
      expect(safeIconUrl(value), value).toBeNull();
    }
  });

  it('never binds an unsafe backend string to an img src', () => {
    const wrapper = mount(IconUpload, {
      props: { modelValue: 'https://attacker.example/x.png', fallbackText: 'X' }
    });

    expect(wrapper.find('img').exists()).toBe(false);
    expect(wrapper.text()).toContain('X');
  });

  it('binds a safe value to the img src', () => {
    const wrapper = mount(IconUpload, {
      props: { modelValue: png, fallbackText: 'X' }
    });

    expect(wrapper.get('img').attributes('src')).toBe(png);
  });
});
