<script setup lang="ts">
import Button from './Button.vue';
import Logo from '../../assets/logo.svg';
import { getVersion } from '@tauri-apps/api/app';
import { onMounted, ref } from 'vue';
import { IntlText, aboutMessages, commonMessages, isolate, t } from '../../i18n';

const emit = defineEmits<{
  (e: 'close'): void;
  (e: 'confirm'): void;
}>();

const appVersion = ref('');
const currentYear = new Date().getFullYear();

onMounted(async () => {
  appVersion.value = await getVersion();
});
</script>

<template>
  <article class="container">
    <header>
      <Logo class="logo" />
      <span class="version">
        {{ t(aboutMessages.version, { version: isolate(appVersion) }) }}
      </span>
    </header>

    <main>
      <p>
        <IntlText :message="aboutMessages.description" />
      </p>

      <p class="copyright">{{ t(aboutMessages.copyright, { year: currentYear }) }}</p>
    </main>

    <footer>
      <Button @click="emit('close')">{{ t(commonMessages.close) }}</Button>
    </footer>
  </article>
</template>

<style scoped>
.container {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 1.5rem;
}

header {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.5rem;
  margin-top: 0.5rem;
}

.logo {
  height: 5rem;
}

main {
  display: flex;
  flex-direction: column;
  gap: 1rem;
  text-align: center;
  color: var(--color-text-secondary);
  line-height: 2rem;
}

.version,
.copyright {
  font-size: 0.875rem;
  color: var(--color-text-secondary);
}

footer {
  display: flex;
  justify-content: flex-end;
  width: 100%;
  gap: 0.75rem;

  /* Pinned inside the modal's scrollport so the button stays visible while
     content scrolls underneath; the opaque background masks passing content.
     The modal shell has no bottom padding — this footer owns the modal's
     bottom spacing, so padding-bottom keeps the pinned background flush
     with the shell's bottom edge */
  position: sticky;
  bottom: 0;
  padding-bottom: 1.5rem;
  background-color: var(--color-bg);
}
</style>
