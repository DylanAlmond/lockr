<script setup lang="ts">
import { computed } from 'vue';
import {
  getLocaleEntry,
  isolate,
  locale,
  localeDisplayName,
  selectableLocales,
  setLocale,
  settingsMessages,
  t
} from '../../i18n';

withDefaults(defineProps<{ compact?: boolean }>(), { compact: false });

const options = computed(() =>
  selectableLocales().map((entry) => {
    const autonym = localeDisplayName(entry.tag);
    return {
      tag: entry.tag,
      label:
        entry.status === 'beta'
          ? t(settingsMessages.languageBetaOption, {
              language: isolate(autonym),
              beta: isolate(t(settingsMessages.languageBeta))
            })
          : autonym
    };
  })
);

const isBeta = computed(() => getLocaleEntry(locale.value)?.status === 'beta');

async function handleChange(event: Event) {
  const target = event.target as HTMLSelectElement;
  try {
    await setLocale(target.value);
  } catch {
    target.value = locale.value;
  }
}
</script>

<template>
  <div class="locale-switcher" :class="{ compact }">
    <select
      class="locale-select"
      :aria-label="t(settingsMessages.languageLabel)"
      :value="locale"
      @change="handleChange"
    >
      <option v-for="option in options" :key="option.tag" :value="option.tag">
        {{ option.label }}
      </option>
    </select>
    <span v-if="isBeta" class="locale-beta">
      {{ t(settingsMessages.languageBeta) }}
    </span>
  </div>
</template>

<style scoped>
.locale-switcher {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  min-width: 0;
}

.locale-select {
  box-sizing: border-box;
  min-width: 10rem;
  padding: 0.5rem 0.75rem;
  border: 1px solid var(--color-border);
  border-radius: 0.5rem;
  background-color: var(--color-bg);
  color: var(--color-text);
  font-family: var(--font-ui);
  font-size: 0.875rem;
  cursor: pointer;
}

.locale-select:focus-visible {
  outline: 2px solid var(--color-accent-muted);
  outline-offset: 2px;
}

.locale-switcher.compact .locale-select {
  min-width: 0;
  max-width: 11rem;
  padding: 0.25rem 0.5rem;
  font-size: 0.8125rem;
}

.locale-beta {
  padding: 0.125rem 0.375rem;
  border-radius: 9999px;
  background-color: var(--color-accent-hover);
  color: var(--color-accent-dark);
  font-size: 0.75rem;
  white-space: nowrap;
}
</style>
