import { createApp } from 'vue';
import App from './App.vue';
import router from './router/index.ts';
import { initLocale } from './i18n';

async function bootstrap() {
  // Set root lang/dir and load the active catalogue before the first render.
  await initLocale();
  createApp(App).use(router).mount('#app');
}

void bootstrap();
