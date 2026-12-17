<script setup lang="ts">
import { computed, ref } from 'vue';
import Button from './Button.vue';
import Input from './Input.vue';
import { MAX_CONFIRMATION_VALUE_LENGTH } from '../../util/limits.ts';
import { IntlText, commonMessages, modalMessages, t } from '../../i18n';

const props = defineProps<{
  title: string;
  message: string;
  actionLabel?: string;
  /** If set, the confirm button stays disabled until the user types this value exactly */
  confirmationValue?: string;
}>();

const emit = defineEmits<{
  (e: 'close'): void;
  (e: 'confirm'): void;
}>();

const confirmationInput = ref('');

const isConfirmDisabled = computed(
  () => !!props.confirmationValue && confirmationInput.value !== props.confirmationValue
);
</script>

<template>
  <article class="container">
    <header>
      <h2 dir="auto">{{ title }}</h2>
    </header>

    <main>
      <p dir="auto">{{ message }}</p>

      <div v-if="confirmationValue" class="confirmation-field">
        <label for="alert-confirmation-input" dir="auto">
          <IntlText
            :message="modalMessages.confirmPrompt"
            :values="{ value: confirmationValue }"
          />
        </label>
        <Input
          id="alert-confirmation-input"
          v-model="confirmationInput"
          type="text"
          dir="auto"
          :maxlength="MAX_CONFIRMATION_VALUE_LENGTH"
          autocomplete="off"
          :placeholder="confirmationValue"
        />
      </div>
    </main>

    <footer>
      <Button variant="outline" @click="emit('close')">{{ t(commonMessages.cancel) }}</Button>
      <Button :disabled="isConfirmDisabled" @click="emit('confirm')">
        {{ props.actionLabel || t(commonMessages.confirm) }}
      </Button>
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
  justify-content: space-between;
  align-items: center;
  margin-top: 0.5rem;
}

header > h2 {
  font-size: 1.5rem;
  font-family: var(--font-geo);
}

main {
  text-align: center;
  color: var(--color-text-secondary);
  line-height: 1.5rem;
}

.confirmation-field {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.5rem;
  margin-top: 1rem;
  text-align: start;

  > label {
    font-size: 0.875rem;
    color: var(--color-text-secondary);
  }
}

footer {
  display: flex;
  justify-content: flex-end;
  gap: 0.75rem;
  width: 100%;

  /* Matches the other modal footers' full width, and is pinned inside the
     modal's scrollport so the buttons stay visible while content scrolls
     underneath; the opaque background masks passing content. The modal shell
     has no bottom padding — this footer owns the modal's bottom spacing, so
     padding-bottom keeps the pinned background flush with the shell's edge */
  position: sticky;
  bottom: 0;
  padding-bottom: 1.5rem;
  background-color: var(--color-bg);
}
</style>
