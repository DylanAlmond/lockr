<script setup lang="ts">
import { ref } from 'vue';
import type { Vault } from '../../types';
import useAppStore from '../../stores/appStore';
import Button from './Button.vue';
import Input from './Input.vue';
import { MAX_MASTER_PASSWORD_LENGTH } from '../../util/limits.ts';

const props = defineProps<{
  vault: Vault;
}>();

const emit = defineEmits<{
  (e: 'close'): void;
  (e: 'confirm'): void;
}>();

const { deleteVaultById } = useAppStore();

const masterPassword = ref('');
const isLoading = ref(false);
const error = ref<string | null>(null);

/** One generic message: wrong password, foreign vault and I/O failures are
 * indistinguishable to the renderer, and the supplied password is not kept
 * after the request. */
const GENERIC_FAILURE = 'Could not delete this vault. Check your master password and try again.';

async function handleDelete() {
  if (!masterPassword.value || isLoading.value) return;

  isLoading.value = true;
  error.value = null;

  const deleted = await deleteVaultById(props.vault.id, masterPassword.value);

  // Drop the password reference whether or not the deletion succeeded.
  masterPassword.value = '';
  isLoading.value = false;

  if (!deleted) {
    error.value = GENERIC_FAILURE;
    return;
  }

  emit('close');
}
</script>

<template>
  <form @submit.prevent="handleDelete" :aria-busy="isLoading">
    <article class="container">
      <header>
        <h2>Delete "{{ vault.name }}"</h2>
      </header>

      <main>
        <p>
          This permanently removes the vault from your profile and moves its file aside. This
          can't be undone from the app. Enter your master password to confirm.
        </p>

        <label class="password-field" for="delete-vault-password">
          Master password
          <Input
            id="delete-vault-password"
            v-model="masterPassword"
            type="password"
            :maxlength="MAX_MASTER_PASSWORD_LENGTH"
            autocomplete="current-password"
            :disabled="isLoading"
          />
        </label>

        <p v-if="error" class="error" role="alert">{{ error }}</p>
      </main>

      <footer>
        <Button variant="outline" :disabled="isLoading" @click="emit('close')">Cancel</Button>
        <Button type="submit" :disabled="isLoading || !masterPassword">
          {{ isLoading ? 'Deleting…' : 'Delete' }}
        </Button>
      </footer>
    </article>
  </form>
</template>

<style scoped>
.container {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 1.5rem;
  width: 100%;
}

header {
  margin-top: 0.5rem;
}

header > h2 {
  font-size: 1.5rem;
  font-family: var(--font-geo);
}

main {
  display: flex;
  flex-direction: column;
  gap: 1rem;
  color: var(--color-text-secondary);
  line-height: 1.5rem;
  width: 100%;
}

.password-field {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  text-align: left;
  font-size: 0.875rem;
}

.error {
  color: var(--color-danger, #b00020);
  font-size: 0.875rem;
}

footer {
  display: flex;
  justify-content: flex-end;
  gap: 0.75rem;
  width: 100%;

  /* Matches the other modal footers: pinned inside the modal's scrollport so
     the buttons stay visible while content scrolls underneath. */
  position: sticky;
  bottom: 0;
  padding-bottom: 1.5rem;
  background-color: var(--color-bg);
}
</style>
