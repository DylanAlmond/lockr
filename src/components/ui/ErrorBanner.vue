<script setup lang="ts">
import { computed } from 'vue';
import { useErrorStore } from '../../stores/errorStore';
import { errorBannerMessages, tError } from '../../i18n/errors';
import { t } from '../../i18n';

const { current, clear } = useErrorStore();

const message = computed(() => (current.value ? tError(current.value) : ''));
const dismissLabel = computed(() => t(errorBannerMessages.dismiss));
</script>

<template>
  <div
    v-if="current"
    class="error-banner"
    role="alert"
    aria-live="assertive"
  >
    <span class="error-banner__message">{{ message }}</span>
    <button
      type="button"
      class="error-banner__dismiss"
      :aria-label="dismissLabel"
      :title="dismissLabel"
      @click="clear"
    >
      <span aria-hidden="true">&times;</span>
    </button>
  </div>
</template>

<style scoped>
.error-banner {
  position: fixed;
  inset-inline: 1rem;
  top: 3.25rem;
  z-index: 1000;
  display: flex;
  align-items: center;
  gap: 0.75rem;
  max-width: 40rem;
  margin-inline: auto;
  padding: 0.75rem 1rem;
  border: 1px solid var(--color-red);
  border-radius: 0.75rem;
  background: var(--color-bg);
  color: var(--color-text);
  box-shadow: var(--shadow-sm);
  font-size: 0.875rem;
}

.error-banner__message {
  flex: 1 1 auto;
  min-width: 0;
  overflow-wrap: anywhere;
}

.error-banner__dismiss {
  flex: 0 0 auto;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 1.75rem;
  height: 1.75rem;
  padding: 0;
  border: none;
  border-radius: 0.375rem;
  background: transparent;
  color: var(--color-text-muted);
  font-size: 1.25rem;
  line-height: 1;
  cursor: pointer;
}

.error-banner__dismiss:hover {
  background: var(--color-hover);
  color: var(--color-text);
}

.error-banner__dismiss:focus-visible {
  outline: none;
  box-shadow: inset 0 0 0 2px var(--color-accent);
}
</style>
