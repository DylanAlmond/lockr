import { createApp } from 'vue';
import App from './App.vue';
import router from './router/index.ts';
import { initLocale } from './i18n';

export async function mountLockrApp(): Promise<void> {
  // Set root lang/dir and load the active catalogue before the first render.
  await initLocale();
  createApp(App).use(router).mount('#app');
}
