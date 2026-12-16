// @vitest-environment node

import { describe, expect, it } from 'vitest';

describe('CSS support-floor build target', () => {
  it('configures Lightning CSS for Safari 15.4 and Chromium 105', async () => {
    const viteConfig = (await import('../../vite.config')).default;
    const resolved = await (
      viteConfig as unknown as (env: { command: string; mode: string }) => Promise<{
        css?: {
          transformer?: string;
          lightningcss?: { targets?: Record<string, number> };
        };
      }>
    )({ command: 'build', mode: 'production' });

    expect(resolved.css?.transformer).toBe('lightningcss');
    expect(resolved.css?.lightningcss?.targets).toEqual({ safari: 984064, chrome: 6881280 });
  });
});
