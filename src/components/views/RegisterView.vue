<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import Button from '../../components/ui/Button.vue';
import Input from '../../components/ui/Input.vue';
import { useRouter } from 'vue-router';
import { useUser } from '../../composables/useUser.ts';
import { Check, Circle, LockOpen } from '@lucide/vue';
import {
  MAX_MASTER_PASSWORD_LENGTH,
  MAX_PROFILE_NAME_LENGTH
} from '../../util/limits.ts';
import type { MasterPasswordEvaluation } from '../../types/index.ts';
import { apiError, parseAppError } from '../../types/errors.ts';
import {
  authMessages,
  commonMessages,
  isolate,
  masterPasswordRuleText,
  masterPasswordWarningText,
  passwordStrengthLabel,
  tError,
  t
} from '../../i18n/index.ts';
import { useErrorStore } from '../../stores/errorStore.ts';

const { register, checkMasterPassword } = useUser();
const router = useRouter();
// The shared error store is the single source of truth for both the global
// banner and the inline registration error.
const { current: error, set: setError, clear: clearError } = useErrorStore();

const name = ref('');
const masterPassword = ref('');
const isLoading = ref(false);
const passwordCheck = ref<MasterPasswordEvaluation | null>(null);

const policyRules = computed(() => {
  const evaluation = passwordCheck.value;
  if (!evaluation) return [];
  return evaluation.rules.flatMap((rule) => {
    const text = masterPasswordRuleText(rule, evaluation);
    return text === null ? [] : [{ code: rule.code, met: rule.met, text }];
  });
});

const warningText = computed(() =>
  masterPasswordWarningText(passwordCheck.value?.warning)
);

// The evaluator is advisory and needs the name for its user-input list. A
// request sequence stops a slow response from overwriting a newer result.
let checkSequence = 0;
watch([name, masterPassword], ([nextName, nextPassword]) => {
  const sequence = ++checkSequence;

  if (!nextPassword) {
    passwordCheck.value = null;
    return;
  }

  checkMasterPassword(nextName, nextPassword).then((result) => {
    if (sequence === checkSequence) {
      passwordCheck.value = result;
    }
  });
});

async function handleRegister() {
  if (!name.value || !masterPassword.value) {
    setError(apiError('validation.registration_required'));
    return;
  }

  if (passwordCheck.value && !passwordCheck.value.acceptable) {
    setError(apiError('validation.password_policy'));
    return;
  }

  isLoading.value = true;
  clearError();

  try {
    const vaults = await register(name.value, masterPassword.value);
    if (vaults && vaults.length > 0) {
      router.push('/all-items');
    } else {
      // Prefer the structured error set by the failed register call; only
      // fall back to the generic registration failure when none is present or
      // the rejection could not be mapped to a specific cause.
      const current = error.value;
      if (!current || current.code === 'internal.unexpected') {
        setError(apiError('auth.registration_failed'));
      }
      isLoading.value = false;
    }
  } catch (e) {
    const parsed = parseAppError(e);
    setError(
      parsed.code === 'internal.unexpected'
        ? apiError('auth.registration_failed')
        : parsed
    );
    isLoading.value = false;
  }
}
</script>

<template>
  <form @submit.prevent="handleRegister" class="login-form">
    <Input
      v-model="name"
      type="text"
      dir="auto"
      :placeholder="t(authMessages.registerNamePlaceholder)"
      name="name"
      :maxlength="MAX_PROFILE_NAME_LENGTH"
      autofocus
    />

    <Input
      v-model="masterPassword"
      type="password"
      dir="ltr"
      :placeholder="t(authMessages.registerMasterPasswordPlaceholder)"
      name="master_password"
      :maxlength="MAX_MASTER_PASSWORD_LENGTH"
    />

    <div v-if="passwordCheck" class="password-policy" aria-live="polite">
      <p class="password-policy__title">{{ t(authMessages.passwordRulesTitle) }}</p>
      <ul class="password-policy__rules">
        <li v-for="rule in policyRules" :key="rule.code" :class="{ met: rule.met }">
          <Check
            v-if="rule.met"
            :size="14"
            class="rule-indicator"
            aria-hidden="true"
          />
          <Circle
            v-else
            :size="14"
            class="rule-indicator"
            aria-hidden="true"
          />
          <span>{{ rule.text }}</span>
        </li>
      </ul>

      <p
        class="password-strength"
        :class="`password-strength--${passwordCheck.score}`"
      >
        {{ t(authMessages.passwordStrength, { strength: isolate(passwordStrengthLabel(passwordCheck.score)) }) }}
      </p>

      <p v-if="!passwordCheck.acceptable && warningText" class="password-hint">
        {{ warningText }}
      </p>
    </div>

    <Button
      type="submit"
      variant="solid"
      :icon-component="LockOpen"
      :disabled="
        isLoading ||
        !name ||
        !masterPassword ||
        (passwordCheck !== null && !passwordCheck.acceptable)
      "
      fill
    >
      <span v-if="isLoading">{{ t(commonMessages.creating) }}</span>
      <span v-else>{{ t(authMessages.createAndUnlock) }}</span>
    </Button>
  </form>

  <p v-if="error" class="error-text">{{ tError(error) }}</p>
</template>

<style scoped>
.password-policy {
  box-sizing: border-box;
  align-self: stretch;
  width: 100%;
  min-width: 0;
  max-width: 100%;
  padding: 0.75rem 1rem;
  border-radius: 0.75rem;
  background: var(--color-hover);
  font-size: 0.85rem;
  line-height: 1.4;
}

.password-policy__title {
  margin: 0 0 0.35rem;
  font-weight: 500;
}

.password-policy__rules {
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
  min-width: 0;
  margin: 0;
  padding: 0;
  list-style: none;
  color: var(--color-text-muted);
}

.password-policy__rules li {
  display: flex;
  align-items: flex-start;
  gap: 0.4rem;
  min-width: 0;
  /* The app-wide `* { flex-shrink: 0 }` would otherwise keep the row at its
     content width and defeat the wrapping rules. */
  flex-shrink: 1;
}

.password-policy__rules li span {
  flex: 1 1 auto;
  min-width: 0;
  overflow-wrap: anywhere;
  word-break: break-word;
}

.password-policy__rules li.met {
  color: var(--color-green);
}

.rule-indicator {
  flex: 0 0 auto;
  margin-top: 0.1rem;
  color: var(--color-text-muted);
}

.password-policy__rules li.met .rule-indicator {
  color: var(--color-green);
}

.password-strength {
  margin: 0.5rem 0 0;
  font-size: 0.875rem;
  font-weight: 500;
}

.password-strength--0,
.password-strength--1 {
  color: #ffb4b4;
}

.password-strength--2 {
  color: #ffd28a;
}

.password-strength--3,
.password-strength--4 {
  color: var(--color-green);
}

.password-hint {
  margin: 0.25rem 0 0;
  color: var(--color-text-muted);
}
</style>
