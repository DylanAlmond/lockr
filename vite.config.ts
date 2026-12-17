import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import svgLoader from 'vite-svg-loader';
import browserslist from 'browserslist';
import { browserslistToTargets } from 'lightningcss';

const host = process.env.TAURI_DEV_HOST;

// Support floor: Safari 15.4 / Chromium 105 (WebKitGTK 2.36+). :has() is kept
// and is the hard CSS floor; Lightning CSS flattens nesting to this target.
const cssTargets = browserslistToTargets(browserslist(['safari >= 15.4', 'chrome >= 105']));

// https://vite.dev/config/
export default defineConfig(async () => ({
  plugins: [vue(), svgLoader()],

  css: {
    transformer: 'lightningcss',
    lightningcss: {
      targets: cssTargets
    }
  },

  // Vite options tailored for Tauri development and only applied in `tauri dev` or `tauri build`
  //
  // 1. prevent Vite from obscuring rust errors
  clearScreen: false,
  // Source maps follow the Tauri debug flag: release builds must never ship them.
  build: {
    sourcemap: process.env.TAURI_ENV_DEBUG === 'true'
  },
  // 2. tauri expects a fixed port, fail if that port is not available
  server: {
    port: 1420,
    strictPort: true,
    host: host || false,
    hmr: host
      ? {
          protocol: 'ws',
          host,
          port: 1421
        }
      : undefined,
    watch: {
      // 3. tell Vite to ignore watching `src-tauri`
      ignored: ['**/src-tauri/**']
    }
  }
}));
