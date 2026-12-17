<script setup lang="ts">
import { ref, computed, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { ChevronRight, EllipsisVertical, Eye, EyeOff, Pencil, Star } from '@lucide/vue';
import Button from '../ui/Button.vue';
import TagList from '../ui/TagList.vue';
import {
  actionMessages,
  commonMessages,
  fieldMessages,
  getIntl,
  isolate,
  itemsMessages,
  kindMessages,
  locale,
  modalMessages,
  strengthMessages,
  t
} from '../../i18n';
import { formatDateTime, toLocaleUpperCase } from '../../util/format.ts';
import ItemField from '../ui/ItemField.vue';
import { VAULT_COLORS } from '../../util/constants.ts';
import Dropdown, { DropdownItem } from '../ui/Dropdown.vue';
import AlertModal from '../ui/AlertModal.vue';
import { useModal } from '../../composables/useModal.ts';
import { useVault } from '../../composables/useVault.ts';
import { markRaw } from 'vue';
import MoveItemModal from '../ui/MoveItemModal.vue';
import useAppStore from '../../stores/appStore.ts';
import { Entropy, Vault } from '../../types/index.ts';
import { SECRET_FIELD_PASSWORD } from '../../util/secrets.ts';
import { safeIconUrl } from '../../util/safeIcon.ts';
import { useSecretReveal } from '../../composables/useSecretReveal.ts';

const route = useRoute();
const router = useRouter();
const { state, updateActiveItem, deleteActiveItem } = useAppStore();
const { getItemSecret, getItemPasswordStrength, getVaultById, copyItemSecret } = useVault();
const { openModal } = useModal();

// Narrowed on the account kind, like the other per-kind views
const account = computed(() => (state.activeItem?.kind === 'account' ? state.activeItem : null));

const displayInitial = computed(() => {
  const label = account.value?.display_name || account.value?.username || '';
  return label ? toLocaleUpperCase(label[0] ?? '', locale.value) : '?';
});

const lastEdited = computed(() =>
  account.value ? formatDateTime(getIntl(), account.value.updated_at) : ''
);
const lastEditedLabel = computed(() =>
  t(itemsMessages.lastEdited, { date: lastEdited.value })
);

const passwordEntropy = ref<Entropy | null>(null);
const strengthDescriptors = [
  strengthMessages.veryWeak,
  strengthMessages.weak,
  strengthMessages.fair,
  strengthMessages.good,
  strengthMessages.excellent
] as const;
const strengthLabel = computed(() => {
  const score = passwordEntropy.value?.score;
  if (score === undefined) return '';
  const descriptor = strengthDescriptors[score] ?? strengthDescriptors[0];
  return t(descriptor);
});

const parentVault = ref<Vault | null>(null);

/** Fetches afresh for every reveal; the reveal primitive drops the value. */
async function fetchPassword(): Promise<string | null> {
  const current = account.value;
  if (!current) return null;
  try {
    return await getItemSecret(current.vault_id, current.id, SECRET_FIELD_PASSWORD);
  } catch {
    // Fetch failed: leave the field masked, same soft behaviour as before.
    return null;
  }
}

// R-S2: one shared 10-second/blur/visibility bound for the revealed password.
const passwordReveal = useSecretReveal({ load: fetchPassword });

function togglePassword() {
  void passwordReveal.toggle();
}

/** Copy is core-owned: the secret never enters the renderer (R-S4/§5). */
async function copyPassword(): Promise<boolean> {
  const current = account.value;
  if (!current) return false;
  return copyItemSecret(current.vault_id, current.id, SECRET_FIELD_PASSWORD);
}

async function toggleFavourite() {
  if (!account.value) return;
  const newFav = !account.value.favourite;
  updateActiveItem({ favourite: newFav });
}

function goToEdit() {
  if (!account.value) return;
  router.push({
    name: route.name as string,
    params: {
      ...route.params,
      itemId: account.value.id,
      mode: 'edit'
    },
    query: route.query
  });
}

async function handleDelete() {
  if (!account.value) return;

  const success = await deleteActiveItem();

  if (success) {
    await router.replace({
      name: route.name as string,
      params: {
        ...route.params,
        itemId: undefined, // Clear selection
        mode: undefined // Clear any modes
      },
      query: route.query
    });
  }
}

const miscMenuItems = computed<DropdownItem[]>(() => [
  {
    label: t(actionMessages.moveToVault),
    disabled: account.value == null,
    onSelect: () => {
      if (!account.value) return;
      openModal(markRaw(MoveItemModal), {
        onClose: () => {},
        onConfirm: () => {}
      });
    }
  },
  {
    label: t(actionMessages.deleteKind, {
      kind: isolate(t(kindMessages.accountName))
    }),
    onSelect: () => {
      openModal(markRaw(AlertModal), {
        title: account.value?.display_name
          ? t(modalMessages.deleteTitle, {
              name: isolate(account.value.display_name)
            })
          : t(modalMessages.deleteUnnamedTitle, {
              kind: isolate(t(kindMessages.accountName))
            }),
        message: t(modalMessages.deleteMessage),
        actionLabel: t(commonMessages.delete),
        confirmationValue: account.value?.display_name || account.value?.username,
        onClose: () => {},
        onConfirm: () => handleDelete()
      });
    }
  }
]);

// clear the local password state so it fetches the correct one next time.
watch(
  () => [account.value?.id, account.value?.updated_at, state.vaultMutationCount],
  async () => {
    // Item changes drop the revealed reference; the next reveal refetches.
    passwordReveal.hide();

    if (account.value) {
      const [vault, entropy] = await Promise.all([
        getVaultById(account.value.vault_id),
        getItemPasswordStrength(account.value.vault_id, account.value.id)
      ]);

      parentVault.value = vault;
      passwordEntropy.value = entropy;
    } else {
      parentVault.value = null;
      passwordEntropy.value = null;
    }
  },
  { immediate: true }
);
</script>

<template>
  <!-- Empty -->
  <div v-if="!account" class="wrapper">{{ t(itemsMessages.accountNotFound) }}</div>

  <!-- View Mode -->
  <div v-else class="wrapper">
    <header>
      <div class="vault-label">
        <span
          class="vault-indicator"
          :style="{ backgroundColor: parentVault?.color || VAULT_COLORS[0].hex }"
          aria-hidden="true"
        ></span>
        <span class="vault-name" dir="auto">{{
          parentVault?.name || t(commonMessages.unknownVault)
        }}</span>
      </div>

      <nav class="header-toolbar">
        <Button
          :aria-label="t(actionMessages.favourite)"
          icon-only
          variant="outline"
          size="small"
          :icon-component="Star"
          :icon-props="{
            fill: account.favourite ? 'var(--color-accent)' : 'none',
            color: account.favourite ? 'var(--color-accent)' : undefined
          }"
          @click="toggleFavourite"
        />

        <Button variant="outline" size="small" :icon-component="Pencil" @click="goToEdit">
          {{ t(commonMessages.edit) }}
        </Button>

        <Dropdown :list="miscMenuItems" #trigger="{ triggerProps }">
          <Button
            class="menu-button"
            :aria-label="
              t(itemsMessages.kindMenuLabel, { kind: isolate(t(kindMessages.accountName)) })
            "
            icon-only
            variant="label"
            size="small"
            :icon-component="EllipsisVertical"
            v-bind="triggerProps"
          />
        </Dropdown>
      </nav>
    </header>

    <main class="thin-scrollbar">
      <section class="descriptor-section">
        <div class="item-icon">
          <img
            v-if="safeIconUrl(account.icon)"
            :src="safeIconUrl(account.icon) ?? undefined"
            :alt="
              t(itemsMessages.kindIconAlt, { kind: isolate(t(kindMessages.accountName)) })
            "
            class="icon-image"
          />
          <span v-else class="icon-text">
            {{ displayInitial }}
          </span>
          <Star
            v-if="account.favourite"
            :size="32"
            :fill="account.favourite ? 'var(--color-accent)' : undefined"
          />
        </div>
        <h1 class="display-name" dir="auto">{{ account.display_name }}</h1>
      </section>

      <section class="item-fields-section">
        <!-- Username -->
        <ItemField
          :id="`${account.id}-username`"
          :label="t(fieldMessages.username)"
          :display-value="account.username"
          :copy-value="account.username"
          :can-copy="!!account.username"
          direction="ltr"
        />

        <!-- Email -->
        <ItemField
          :id="`${account.id}-email`"
          :label="t(fieldMessages.email)"
          :display-value="account.email || t(itemsMessages.noEmail)"
          :copy-value="account.email"
          :can-copy="!!account.email"
          direction="ltr"
        />

        <!-- Password -->
        <ItemField
          :id="`${account.id}-password`"
          :label="t(fieldMessages.password)"
          :display-value="
            !passwordEntropy?.guesses
              ? t(commonMessages.noValue)
              : passwordReveal.visible.value
                ? passwordReveal.value.value
                : '••••••••••••••••'
          "
          :copy-action="copyPassword"
          :can-copy="!!passwordEntropy?.guesses"
          direction="ltr"
        >
          <template #actions>
            <span v-if="passwordEntropy?.guesses" class="password-strength">
              {{ strengthLabel }}
            </span>

            <!-- Only show the Eye toggle if a password actually exists -->
            <Button
              v-if="passwordEntropy?.guesses"
              :aria-label="t(actionMessages.viewPassword)"
              icon-only
              variant="outline"
              size="small"
              :icon-component="passwordReveal.visible.value ? EyeOff : Eye"
              @click="togglePassword"
            />
          </template>
        </ItemField>
      </section>

      <section class="tags-section">
        <h2>{{ t(fieldMessages.tags) }}</h2>
        <TagList :modelValue="account.tags" />
      </section>

      <section class="timestamp-section">
        <ChevronRight :size="20" class="dir-icon" />
        <span>{{ lastEditedLabel }}</span>
      </section>
    </main>
  </div>
</template>

<style scoped>
.wrapper {
  display: flex;
  flex-direction: column;
  height: 100%;
  overflow: hidden;
  flex: 1;
}

header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 1rem;
}

main {
  display: flex;
  flex-direction: column;
  box-sizing: border-box;
  gap: 1.5rem;
  padding: 1rem;
  flex: 1;
  overflow-y: auto;
  overflow-x: hidden;
}

.menu-button {
  --button-icon-size: 1.5rem;
}

.vault-label {
  display: flex;
  align-items: center;
  gap: 0.75rem;

  .vault-indicator {
    width: 1rem;
    height: 1rem;
    aspect-ratio: 1;
    border-radius: 0.25rem;
  }

  .vault-name {
    font-size: 1.125rem;
    font-weight: 350;

    @supports (text-box-trim: trim-both) {
      text-box-trim: trim-both;
      text-box-edge: cap alphabetic;
    }
  }
}

.header-toolbar {
  display: flex;
  gap: 0.75rem;
}

.descriptor-section {
  display: flex;
  align-items: center;
  gap: 1rem;
  padding: 0.75rem 0rem;
}

.item-icon {
  position: relative;
  display: flex;
  justify-content: center;
  align-items: center;
  width: 5.25rem;
  height: 5.25rem;
  aspect-ratio: 1/1;
  font-size: 2rem;
  font-family: var(--font-geo);
  font-weight: 500;
  background-color: var(--color-accent-hover);
  color: var(--color-accent);
  border-radius: 0.75rem;
  box-shadow: var(--shadow-sm);

  .icon-image {
    width: 100%;
    height: 100%;
    object-fit: cover;
    border-radius: 0.75rem;
  }

  .icon-text {
    pointer-events: none;
  }

  > svg {
    position: absolute;
    inset-inline-end: -1rem;
    bottom: -0.5rem;
  }
}

.display-name {
  font-size: 2rem;
  font-family: var(--font-geo);
}

.item-fields-section {
  display: flex;
  flex-direction: column;
  width: 100%;

  & > *:first-child {
    border-radius: 0.75rem 0.75rem 0 0;
  }

  & > *:last-child {
    border-radius: 0 0 0.75rem 0.75rem;
  }

  & > *:not(:last-child) {
    border-bottom: none;
  }
}

.password-strength {
  margin-inline-end: 0.5rem;
  font-size: 0.875rem;
  font-weight: 500;
  color: var(--color-green);
}

.tags-section {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  padding: 0rem 1.5rem;

  > h2 {
    font-weight: 400;
    font-size: 0.875rem;
    color: var(--color-accent-muted);
    margin-bottom: 0.25rem;
  }
}

.timestamp-section {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  padding: 1.5rem;
  padding-inline-end: 0rem;

  @supports (text-box-trim: trim-both) {
    text-box-trim: trim-both;
    text-box-edge: cap alphabetic;
  }

  > svg {
    color: var(--color-text-muted);
  }
}
</style>
