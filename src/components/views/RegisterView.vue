<script setup lang="ts">
import { ref, watch } from 'vue';
import Button from '../../components/ui/Button.vue';
import Input from '../../components/ui/Input.vue';
import { useRouter } from 'vue-router';
import { useUser } from '../../composables/useUser.ts';
import { LockOpen } from '@lucide/vue';
import type { MasterPasswordEvaluation } from '../../types/index.ts';

const { register, checkMasterPassword, error: userError } = useUser();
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
  userError.value = null;

  try {
    const vaults = await register(name.value, masterPassword.value);
    if (vaults && vaults.length > 0) {
      router.push('/all-items');
    } else {
      // The core is authoritative; surface its policy message verbatim.
      error.value = userError.value || 'Failed to create a new user.';
      isLoading.value = false;
    }
  } catch (e) {
    console.error(e);
    error.value = String(e);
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
      autofocus
    />

    <Input
      v-model="masterPassword"
      type="password"
      placeholder="Enter a new master password..."
      name="master_password"
    />

    <div class="password-policy" aria-live="polite">
      <p class="password-policy__title">Master password rules</p>
      <ul class="password-policy__rules">
        <li :class="{ met: passwordCheck?.lengthOk }">
          At least {{ passwordCheck?.minimumLength ?? 12 }} characters
        </li>
        <li :class="{ met: passwordCheck?.strengthOk }">
          Strength score {{ passwordCheck?.minimumScore ?? 3 }} of 4 or higher
        </li>
        <li>Not based on your name, Lockr or the words "master password"</li>
      </ul>

      <p v-if="passwordCheck" class="password-strength">
        Strength: {{ passwordCheck.score }} / 4
        <span v-if="passwordCheck.acceptable"> - ready</span>
      </p>

      <p
        v-if="passwordCheck && !passwordCheck.acceptable && passwordCheck.warning"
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
  width: 100%;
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
  margin: 0;
  padding-left: 1.1rem;
  color: var(--color-text-muted);
}

.password-policy__rules li.met {
  color: var(--color-accent);
}

.password-strength {
  margin: 0.5rem 0 0;
  font-weight: 500;
}

.password-hint {
  margin: 0.25rem 0 0;
  color: var(--color-text-muted);
}
</style>
