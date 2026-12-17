<script setup lang="ts">
import { Eye, EyeOff } from '@lucide/vue';
import { computed, useAttrs, type Component } from 'vue';
import { useSecretReveal } from '../../composables/useSecretReveal.ts';
import { actionMessages, fieldMessages, isolate, t } from '../../i18n';

interface Props {
  modelValue?: string | null;
  type?: 'text' | 'email' | 'password' | 'search' | 'url' | 'tel' | 'number';
  placeholder?: string;
  disabled?: boolean;
  name?: string;
  id?: string;
  autocomplete?: string;
  dir?: 'auto' | 'ltr' | 'rtl';
  iconComponent?: Component;
}

defineOptions({ inheritAttrs: false });

const props = withDefaults(defineProps<Props>(), {
  modelValue: '',
  type: 'text',
  placeholder: '',
  disabled: false
});

const emit = defineEmits<{
  (e: 'update:modelValue', value: string): void;
}>();

const attrs = useAttrs();

// class/style stay on the wrapper; everything else (required, maxlength, aria-*, etc.) belongs on the real <input>
const inputAttrs = computed(() => {
  const { class: _class, style: _style, ...rest } = attrs;
  return rest;
});

// R-S2: the password toggle shares the same reveal bound as the detail views.
// The value lives in the form model; hiding only switches the input back to
// password type, it does not erase the user's draft (R-S7).
const reveal = useSecretReveal({ load: () => props.modelValue ?? null });

const inputType = computed(() => {
  if (props.type !== 'password') {
    return props.type;
  }

  return reveal.visible.value ? 'text' : 'password';
});

const localValue = computed({
  get: () => props.modelValue,
  set: (value: string) => emit('update:modelValue', value)
});

const hasPasswordToggle = computed(() => props.type === 'password');

// Secrets stay LTR whether masked or revealed unless a caller overrides dir.
const resolvedDir = computed(
  () => props.dir ?? (props.type === 'password' ? 'ltr' : undefined)
);

const passwordToggleLabel = computed(() => {
  const field = isolate(t(fieldMessages.password));
  return reveal.visible.value
    ? t(actionMessages.hideField, { field })
    : t(actionMessages.revealField, { field });
});

function togglePassword() {
  void reveal.toggle();
}
</script>

<template>
  <div class="input" :class="attrs.class" :style="attrs.style as any">
    <component
      v-if="iconComponent"
      :is="iconComponent"
      class="input__icon"
      :stroke-width="2"
      aria-hidden="true"
    />

    <input
      v-bind="inputAttrs"
      v-model="localValue"
      :id="id"
      :name="name"
      :type="inputType"
      :placeholder="placeholder"
      :disabled="disabled"
      :autocomplete="autocomplete"
      :dir="resolvedDir"
      class="input__field"
    />

    <button
      v-if="hasPasswordToggle"
      type="button"
      class="input__action"
      :aria-label="passwordToggleLabel"
      :aria-pressed="reveal.visible.value"
      @click="togglePassword"
    >
      <EyeOff v-if="reveal.visible.value" :stroke-width="1.5" />

      <Eye v-else :stroke-width="1.5" />
    </button>
  </div>
</template>

<style scoped>
.input {
  display: flex;
  align-items: center;
  gap: 0.5rem;

  width: 100%;
  height: 2.5rem;
  padding: 0.75rem;
  margin: 0;
  box-sizing: border-box;

  border-radius: 0.75rem;

  background: var(--color-hover);

  transition:
    box-shadow 0.2s ease,
    border-color 0.2s ease;
}

/* Corner smoothing */
@supports (corner-shape: squircle) {
  .input {
    corner-shape: squircle;
    border-radius: 1.5rem;
  }
}

.input:focus-within {
  box-shadow: inset 0 0 0 2px var(--color-accent);
}

.input__icon {
  flex: none;
  width: 1.125rem;
  height: 1.125rem;
  color: var(--color-text-muted);
  stroke-width: 1.5;
}

.input__field {
  flex: 1;
  min-width: 0;

  padding: 0;
  padding-block: 0;
  padding-inline: 0;
  margin: 0;

  appearance: none;
  border: none;
  outline: none;
  background: transparent;

  font: inherit;
  font-size: 1rem;
  font-weight: 300;
  line-height: 1;

  @supports (text-box-trim: trim-both) {
    text-box-trim: trim-both;
  }

  /* color: var(--color-text-tertiary); */
}

.input__field::-ms-reveal {
  display: none;
}

.input__field::placeholder {
  color: var(--color-text-muted);
  opacity: 1;
}

.input__field:disabled {
  cursor: not-allowed;
}

.input:has(.input__field:disabled) {
  opacity: 0.5;
  cursor: not-allowed;
}

.input__field:-webkit-autofill,
.input__field:-webkit-autofill:hover,
.input__field:-webkit-autofill:focus {
  -webkit-text-fill-color: var(--color-text-tertiary);
  transition: background-color 9999s;
}

.input__action {
  appearance: none;
  border: none;
  outline: none;
  padding: 0;
  margin: 0;

  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;

  width: 1.125rem;
  height: 1.125rem;

  background: transparent;
  color: var(--color-text-muted);

  cursor: pointer;

  transition:
    color 0.2s ease,
    opacity 0.2s ease;
}

.input__action:hover {
  color: var(--color-text);
}

.input__action:focus-visible {
  color: var(--color-accent);
}

.input__action svg {
  width: 100%;
  height: 100%;
  stroke-width: 1.5;
}
</style>
