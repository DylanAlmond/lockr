import { createApp } from 'vue';
import App from './App.vue';
import router from './router/index.ts';

export function mountLockrApp(): void {
  createApp(App).use(router).mount('#app');
}
