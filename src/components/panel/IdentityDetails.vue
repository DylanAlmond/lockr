<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { ChevronRight, EllipsisVertical, Pencil, Star } from '@lucide/vue';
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
  t
} from '../../i18n';
import { formatDateTime, toLocaleUpperCase } from '../../util/format.ts';
import ItemField from '../ui/ItemField.vue';
import { VAULT_COLORS } from '../../util/constants.ts';
import Dropdown, { DropdownItem } from '../ui/Dropdown.vue';
import AlertModal from '../ui/AlertModal.vue';
import MoveItemModal from '../ui/MoveItemModal.vue';
import { useModal } from '../../composables/useModal.ts';
import { useVault } from '../../composables/useVault.ts';
import { markRaw } from 'vue';
import useAppStore from '../../stores/appStore.ts';
import { Vault } from '../../types/index.ts';
import { safeIconUrl } from '../../util/safeIcon.ts';

const route = useRoute();
const router = useRouter();
const { state, updateActiveItem, deleteActiveItem } = useAppStore();
const { getVaultById } = useVault();
const { openModal } = useModal();

const parentVault = ref<Vault | null>(null);

const identity = computed(() =>
  state.activeItem?.kind === 'identity' ? state.activeItem : null
);

const displayLabel = computed(
  () =>
    identity.value?.display_name ||
    identity.value?.full_name ||
    t(commonMessages.untitled)
);

const displayInitial = computed(() =>
  toLocaleUpperCase(displayLabel.value[0] ?? '', locale.value)
);

const lastEdited = computed(() =>
  identity.value ? formatDateTime(getIntl(), identity.value.updated_at) : ''
);
const lastEditedLabel = computed(() =>
  t(commonMessages.lastEdited, { date: isolate(lastEdited.value) })
);

async function toggleFavourite() {
  if (!identity.value) return;
  updateActiveItem({ favourite: !identity.value.favourite });
}

function goToEdit() {
  if (!identity.value) return;
  router.push({
    name: route.name as string,
    params: {
      ...route.params,
      itemId: identity.value.id,
      mode: 'edit'
    },
    query: route.query
  });
}

async function handleDelete() {
  if (!identity.value) return;

  const success = await deleteActiveItem();

  if (success) {
    await router.replace({
      name: route.name as string,
      params: {
        ...route.params,
        itemId: undefined,
        mode: undefined
      },
      query: route.query
    });
  }
}

const miscMenuItems = computed<DropdownItem[]>(() => [
  {
    label: t(actionMessages.moveToVault),
    disabled: !identity.value,
    onSelect: () => {
      if (!identity.value) return;
      openModal(markRaw(MoveItemModal), {
        onClose: () => {},
        onConfirm: () => {}
      });
    }
  },
  {
    label: t(actionMessages.deleteKind, {
      kind: isolate(t(kindMessages.identityName))
    }),
    onSelect: () => {
      const name = identity.value?.display_name || identity.value?.full_name;
      openModal(markRaw(AlertModal), {
        title: name
          ? t(modalMessages.deleteTitle, { name: isolate(name) })
          : t(actionMessages.deleteKind, {
              kind: isolate(t(kindMessages.identityName))
            }),
        message: t(modalMessages.deleteMessage),
        actionLabel: t(commonMessages.delete),
        confirmationValue: identity.value?.display_name || identity.value?.full_name || undefined,
        onClose: () => {},
        onConfirm: () => handleDelete()
      });
    }
  }
]);

// Clear parent vault when the active item changes
watch(
  () => [state.activeItem?.id, state.activeItem?.vault_id],
  async () => {
    if (identity.value) {
      parentVault.value = await getVaultById(identity.value.vault_id);
    } else {
      parentVault.value = null;
    }
  },
  { immediate: true }
);
</script>

<template>
  <!-- Empty -->
  <div v-if="!identity" class="wrapper">{{ t(itemsMessages.identityNotFound) }}</div>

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
            fill: identity.favourite ? 'var(--color-accent)' : 'none',
            color: identity.favourite ? 'var(--color-accent)' : undefined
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
              t(itemsMessages.kindMenuLabel, { kind: isolate(t(kindMessages.identityName)) })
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
            v-if="safeIconUrl(identity.icon)"
            :src="safeIconUrl(identity.icon) ?? undefined"
            :alt="
              t(itemsMessages.kindIconAlt, { kind: isolate(t(kindMessages.identityName)) })
            "
            class="icon-image"
          />
          <span v-else class="icon-text">{{ displayInitial }}</span>
          <Star
            v-if="identity.favourite"
            :size="32"
            :fill="identity.favourite ? 'var(--color-accent)' : 'none'"
            color="var(--color-accent)"
          />
        </div>
        <h1 class="display-name" dir="auto">{{ displayLabel }}</h1>
      </section>

      <section class="fields-section">
        <!-- Full Name -->
        <ItemField
          :label="t(fieldMessages.fullName)"
          :displayValue="identity.full_name"
          direction="auto"
        />

        <!-- Email -->
        <ItemField
          :label="t(fieldMessages.email)"
          type="email"
          :displayValue="identity.email"
          :copyValue="identity.email"
          direction="ltr"
        />

        <!-- Phone -->
        <ItemField
          :label="t(fieldMessages.phone)"
          type="tel"
          :displayValue="identity.phone"
          :copyValue="identity.phone"
          direction="auto"
        />

        <!-- Address -->
        <ItemField
          :label="t(fieldMessages.addressLine1)"
          :displayValue="identity.address_line1"
          direction="auto"
        />

        <ItemField
          :label="t(fieldMessages.addressLine2)"
          :displayValue="identity.address_line2"
          direction="auto"
        />

        <ItemField
          :label="t(fieldMessages.city)"
          :displayValue="identity.city"
          direction="auto"
        />

        <ItemField
          :label="t(fieldMessages.postalCode)"
          :displayValue="identity.postal_code"
          direction="auto"
        />

        <ItemField
          :label="t(fieldMessages.country)"
          :displayValue="identity.country"
          direction="auto"
        />
      </section>

      <section class="tags-section">
        <h2>{{ t(fieldMessages.tags) }}</h2>
        <TagList :modelValue="identity.tags" />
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

.fields-section {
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
