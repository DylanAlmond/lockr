<script setup lang="ts">
import { computed } from 'vue';
import { useErrorStore } from '../../stores/errorStore';
import { errorBannerMessages, tError } from '../../i18n/errors';
import { t } from '../../i18n';

withDefaults(
  defineProps<{
    placement?: 'workspace' | 'auth';
  }>(),
  {
    placement: 'workspace'
  }
);

const { current, clear } = useErrorStore();

const message = computed(() => (current.value ? tError(current.value) : ''));
const dismissLabel = computed(() => t(errorBannerMessages.dismiss));
</script>

<template>
  <div
    v-if="current"
    class="error-banner"
    :class="`error-banner--${placement}`"
    role="alert"
    aria-live="assertive"
  >
    <span class="error-banner__icon" aria-hidden="true">
      <svg
        width="18"
        height="18"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        stroke-linecap="round"
        stroke-linejoin="round"
      >
        <path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3" />
        <path d="M12 9v4" />
        <path d="M12 17h.01" />
      </svg>
    </span>
    <span class="error-banner__message">{{ message }}</span>
    <button
      type="button"
      class="error-banner__dismiss"
      :aria-label="dismissLabel"
      :title="dismissLabel"
      @click="clear"
    >
      {{ dismissLabel }}
    </button>
  </div>
</template>

<style scoped>
.error-banner {
  display: flex;
  align-items: center;
  gap: 0.85rem;
  flex-shrink: 0;
  box-sizing: border-box;
  color: var(--color-text);
  font-size: 0.84rem;
}

.error-banner--workspace {
  width: 100%;
  padding: 0.85rem 1rem;
  border-bottom: 1px solid var(--color-red-border);
  background: var(--color-red-tint);
}

.error-banner--auth {
  position: fixed;
  top: 4.25rem;
  inset-inline: 0;
  z-index: 50;
  width: min(22.5rem, calc(100% - 2rem));
  margin-inline: auto;
  padding: 0.7rem 0.85rem;
  border: 1px solid var(--color-red-border);
  border-radius: 0.75rem;
  background: var(--color-red-tint);
  box-shadow: var(--shadow-sm);
}

.error-banner__icon {
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  width: 2rem;
  height: 2rem;
  border-radius: 999px;
  background: var(--color-red-tint-strong);
  color: var(--color-red);
}

.error-banner__message {
  flex: 1 1 auto;
  min-width: 0;
  overflow-wrap: anywhere;
  color: var(--color-red-dark);
  font-weight: 500;
  line-height: 1.4;
}

.error-banner__dismiss {
  flex: 0 0 auto;
  height: 2rem;
  padding: 0 0.8rem;
  border: 1px solid var(--color-red-border);
  border-radius: 0.6rem;
  background: var(--color-bg);
  color: var(--color-red-dark);
  font-size: 0.78rem;
  font-weight: 600;
  line-height: 1;
  cursor: pointer;
}

.error-banner__dismiss:hover {
  background: var(--color-red-tint-strong);
}

.error-banner__dismiss:focus-visible {
  outline: none;
  box-shadow: 0 0 0 2px var(--color-accent);
}
</style>
