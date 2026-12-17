<script setup lang="ts">
import { computed, markRaw, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { ArrowLeft } from '@lucide/vue';
import AppShell from '../layout/AppShell.vue';
import Button from '../ui/Button.vue';
import ItemField from '../ui/ItemField.vue';
import IconUpload from '../ui/IconUpload.vue';
// import ColorPicker from '../ui/ColorPicker.vue';
import AlertModal from '../ui/AlertModal.vue';
import { useModal } from '../../composables/useModal.ts';
import { useUser } from '../../composables/useUser.ts';
import { VAULT_COLORS } from '../../util/constants.ts';
import { MAX_PROFILE_NAME_LENGTH } from '../../util/limits.ts';
import LocaleSwitcher from '../ui/LocaleSwitcher.vue';
import {
  IntlText,
  commonMessages,
  fieldMessages,
  getIntl,
  isolate,
  locale,
  localeDisplayName,
  navMessages,
  settingsMessages as messages,
  t
} from '../../i18n';
import { formatDateTime, toLocaleUpperCase } from '../../util/format.ts';

const router = useRouter();
const { user, isLoading, updateProfile, deleteUser } = useUser();
const { openModal } = useModal();

const form = ref<{ name: string; color: string; icon: string | null }>({
  name: '',
  color: VAULT_COLORS[0].hex,
  icon: null
});

const displayInitial = computed(() => {
  const label = form.value.name || t(commonMessages.noUser);
  return toLocaleUpperCase(label[0] ?? '', locale.value) || '?';
});

const probeDate = new Date();
const probeValues = computed(() => ({
  language: isolate(localeDisplayName(locale.value)),
  date: isolate(formatDateTime(getIntl(), probeDate))
}));

const hasChanges = computed(() => {
  if (!user.value) return false;
  return (
    form.value.name !== user.value.name ||
    form.value.color !== user.value.color ||
    form.value.icon !== user.value.icon
  );
});

async function handleSave() {
  if (!hasChanges.value || !form.value.name.trim()) return;
  await updateProfile({
    name: form.value.name.trim(),
    color: form.value.color,
    icon: form.value.icon
  });
}

function handleDeleteAccount() {
  openModal(markRaw(AlertModal), {
    title: t(messages.deleteAccount),
    message: t(messages.deleteAccountMessage),
    actionLabel: t(commonMessages.delete),
    confirmationValue: user.value?.name,
    onClose: () => {},
    onConfirm: async () => {
      const success = await deleteUser();

      if (success) {
        router.replace('/auth');
      }
    }
  });
}

// Keep the local form in sync whenever the backend user profile changes
watch(
  user,
  (current) => {
    form.value = {
      name: current?.name || '',
      color: current?.color || VAULT_COLORS[0].hex,
      icon: current?.icon || null
    };
  },
  { immediate: true }
);
</script>

<template>
  <AppShell>
    <template #titlebar>
      <Button
        class="back-button"
        :aria-label="t(navMessages.back)"
        variant="label"
        icon-only
        :icon-component="ArrowLeft"
        :icon-props="{ class: 'dir-icon' }"
        @click="router.back()"
      />
      <!-- <h1 class="titlebar-heading">Settings</h1> -->
    </template>

    <div class="settings-page thin-scrollbar">
      <div class="settings-container">
        <section class="settings-section">
          <h2>{{ t(messages.profileHeading) }}</h2>

          <form class="profile-form" @submit.prevent="handleSave">
            <div class="profile-row">
              <IconUpload
                v-model="form.icon"
                :fallback-text="displayInitial"
                :aria-label="t(messages.uploadProfilePicture)"
              />

              <ItemField
                class="name-field"
                :label="t(fieldMessages.name)"
                type="text"
                required
                input
                v-model="form.name"
                :maxlength="MAX_PROFILE_NAME_LENGTH"
                :placeholder="t(fieldMessages.profileNamePlaceholder)"
                direction="auto"
              />
            </div>

            <!-- <ColorPicker v-model="form.color" :disabled="isLoading" /> -->

            <div class="section-footer">
              <Button type="submit" :disabled="isLoading || !hasChanges || !form.name.trim()">
                {{ isLoading ? t(commonMessages.saving) : t(commonMessages.saveChanges) }}
              </Button>
            </div>
          </form>
        </section>

        <section class="settings-section">
          <h2>{{ t(messages.languageLabel) }}</h2>
          <LocaleSwitcher />
          <p class="section-hint language-probe">
            <IntlText :message="commonMessages.probe" :values="probeValues" />
          </p>
        </section>

        <section class="settings-section">
          <h2>{{ t(messages.vaultDataHeading) }}</h2>
          <p id="vault-data-hint" class="section-hint">
            {{ t(messages.vaultDataHint) }}
          </p>

          <div class="section-actions">
            <Button
              variant="outline"
              disabled
              :title="t(messages.comingSoon)"
              aria-describedby="vault-data-hint"
            >
              {{ t(messages.importVaults) }}
            </Button>
            <Button
              variant="outline"
              disabled
              :title="t(messages.comingSoon)"
              aria-describedby="vault-data-hint"
            >
              {{ t(messages.exportVaults) }}
            </Button>
          </div>
        </section>

        <section class="settings-section danger-zone">
          <h2>{{ t(messages.dangerZoneHeading) }}</h2>
          <p class="section-hint">
            {{ t(messages.dangerZoneHint) }}
          </p>

          <div class="section-actions">
            <Button variant="danger" @click="handleDeleteAccount">
              {{ t(messages.deleteAccount) }}
            </Button>
          </div>
        </section>
      </div>
    </div>
  </AppShell>
</template>

<style scoped>
.titlebar-heading {
  font-family: var(--font-geo);
  font-size: 1.25rem;
  font-weight: 500;
  margin-block: auto;
  margin-inline-start: auto;
  margin-inline-end: 0;
}

.back-button {
  margin-inline-end: auto;
}

.settings-page {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
}

.settings-container {
  display: flex;
  flex-direction: column;
  gap: 3rem;
  max-width: 32rem;
  margin-block: 0;
  margin-inline: auto;
  padding: 2.5rem 1.5rem;
}

.settings-section {
  display: flex;
  flex-direction: column;
  gap: 1rem;

  > h2 {
    font-family: var(--font-geo);
    font-size: 1.25rem;
    font-weight: 500;
  }
}

.section-hint {
  margin-top: -0.5rem;
  color: var(--color-text-muted);
  font-size: 0.875rem;
}

.section-actions {
  display: flex;
  gap: 0.75rem;
}

.section-footer {
  display: flex;
  /* justify-content: flex-end; */
}

.profile-form {
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

.profile-row {
  display: flex;
  align-items: center;
  gap: 1.25rem;

  > :last-child {
    flex: 1;
  }
}

.name-field {
  width: 100%;
  border-radius: 0.75rem;
  flex: 1;
}

.danger-zone {
  padding-top: 1rem;
  border-top: 1px solid var(--color-border);

  > h2 {
    color: var(--color-red);
  }
}
</style>
