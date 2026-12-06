<script setup lang="ts">
import { ref, watch } from 'vue';
import Button from '../../components/ui/Button.vue';
import Input from '../../components/ui/Input.vue';
import { useRouter } from 'vue-router';
import { useUser } from '../../composables/useUser.ts';
import { Check, Circle, LockOpen } from '@lucide/vue';
import { PASSWORDSTRENGTHS } from '../../util/constants.ts';
import {
  MAX_MASTER_PASSWORD_LENGTH,
  MAX_PROFILE_NAME_LENGTH
} from '../../util/limits.ts';
import type { MasterPasswordEvaluation } from '../../types/index.ts';

const { register, checkMasterPassword } = useUser();
const router = useRouter();

const name = ref('');
const masterPassword = ref('');
const error = ref('');
const isLoading = ref(false);
const passwordCheck = ref<MasterPasswordEvaluation | null>(null);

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
    error.value = 'Please enter a name and a master password.';
    return;
  }

  if (passwordCheck.value && !passwordCheck.value.acceptable) {
    error.value = 'Choose a master password that meets the rules below.';
    return;
  }

  isLoading.value = true;
  error.value = '';

  try {
    const vaults = await register(name.value, masterPassword.value);
    if (vaults && vaults.length > 0) {
      router.push('/all-items');
    } else {
      // Re-evaluate the same policy before showing anything. Only a policy
      // rejection gets its rule-specific message; Io/serde and other core
      // errors stay generic so no path or identifier is echoed (F-29/G8).
      const check = await checkMasterPassword(name.value, masterPassword.value);
      error.value =
        check && !check.acceptable && check.errorMessage
          ? check.errorMessage
          : 'Failed to create a new user.';
      isLoading.value = false;
    }
  } catch {
    error.value = 'Failed to create a new user.';
    isLoading.value = false;
  }
}
</script>

<template>
  <form @submit.prevent="handleRegister" class="login-form">
    <Input
      v-model="name"
      type="text"
      placeholder="Enter a new user name..."
      name="name"
      :maxlength="MAX_PROFILE_NAME_LENGTH"
      autofocus
    />

    <Input
      v-model="masterPassword"
      type="password"
      placeholder="Enter a new master password..."
      name="master_password"
      :maxlength="MAX_MASTER_PASSWORD_LENGTH"
    />

    <div v-if="passwordCheck" class="password-policy" aria-live="polite">
      <p class="password-policy__title">Master password rules</p>
      <ul class="password-policy__rules">
        <li
          v-for="rule in passwordCheck.rules"
          :key="rule.text"
          :class="{ met: rule.met }"
        >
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
        Strength: {{ PASSWORDSTRENGTHS[passwordCheck.score] }}
      </p>

      <p
        v-if="!passwordCheck.acceptable && passwordCheck.warning"
        class="password-hint"
      >
        {{ passwordCheck.warning }}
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
      <span v-if="isLoading">Creating...</span>
      <span v-else>Create &amp; Unlock</span>
    </Button>
  </form>

  <p v-if="error" class="error-text">{{ error }}</p>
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
