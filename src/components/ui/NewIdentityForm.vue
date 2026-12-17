<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { CreateItemProps, useVault } from '../../composables/useVault.ts';
import { Vault } from '../../types/index.ts';
import ItemField from './ItemField.vue';
import Button from './Button.vue';
import IconUpload from './IconUpload.vue';
import Select from './Select.vue';
import {
  actionMessages,
  commonMessages,
  fieldMessages,
  formMessages,
  kindMessages,
  locale,
  t
} from '../../i18n';
import { toLocaleUpperCase } from '../../util/format.ts';
import {
  MAX_ADDRESS_LINE_LENGTH,
  MAX_CITY_LENGTH,
  MAX_COUNTRY_LENGTH,
  MAX_EMAIL_LENGTH,
  MAX_IDENTITY_FULL_NAME_LENGTH,
  MAX_PHONE_LENGTH,
  MAX_POSTAL_CODE_LENGTH
} from '../../util/limits.ts';

const { getUnlockedVaults } = useVault();

const props = defineProps<{ defaultVaultId?: string | null }>();

const emit = defineEmits<{
  (e: 'submit', data: CreateItemProps): void;
  (e: 'close'): void;
}>();

const vaults = ref<Vault[]>([]);

interface IdentityForm {
  vaultId: string;
  icon: string | null;
  full_name: string;
  email: string | null;
  phone: string | null;
  address_line1: string | null;
  address_line2: string | null;
  city: string | null;
  postal_code: string | null;
  country: string | null;
}

const form = ref<IdentityForm>({
  vaultId: '',
  icon: null,
  full_name: '',
  email: null,
  phone: null,
  address_line1: null,
  address_line2: null,
  city: null,
  postal_code: null,
  country: null
});

const displayInitial = computed(() => {
  const label = form.value.full_name || t(kindMessages.identityName);
  return toLocaleUpperCase(label[0] ?? '', locale.value);
});

function handleSubmit() {
  const { vaultId, icon, ...fields } = form.value;
  if (!vaultId || !fields.full_name.trim()) return;

  emit('submit', {
    vaultId,
    icon,
    data: {
      kind: 'identity',
      ...fields
    }
  });
}

// Pre-fill the in-context vault once vaults are known
watch(
  () => [vaults.value, props.defaultVaultId],
  () => {
    if (!form.value.vaultId && props.defaultVaultId) {
      form.value.vaultId = props.defaultVaultId;
    }
  },
  { immediate: true }
);

onMounted(async () => {
  vaults.value = await getUnlockedVaults();
});
</script>

<template>
  <form @submit.prevent="handleSubmit">
    <article class="container">
      <header>
        <h2>{{ t(formMessages.newIdentityTitle) }}</h2>
      </header>

      <IconUpload
        v-model="form.icon"
        :fallback-text="displayInitial"
        :aria-label="t(actionMessages.uploadIdentityIcon)"
        :hint="t(actionMessages.uploadIconHint)"
      />

      <main>
        <section class="identity-fields-section">
          <div class="select-field">
            <h2>{{ t(fieldMessages.vault) }}</h2>
            <Select
              v-model="form.vaultId"
              :options="vaults.map((v) => ({ value: v.id, label: v.name }))"
              required
              fill
            />
          </div>

          <!-- Full Name -->
          <ItemField
            :label="t(fieldMessages.fullName)"
            type="text"
            required
            input
            v-model="form.full_name"
            :maxlength="MAX_IDENTITY_FULL_NAME_LENGTH"
            :placeholder="t(fieldMessages.fullNamePlaceholder)"
            direction="auto"
          />

          <!-- Email -->
          <ItemField
            :label="t(fieldMessages.email)"
            type="email"
            input
            v-model="form.email"
            :maxlength="MAX_EMAIL_LENGTH"
            :placeholder="t(fieldMessages.emailPlaceholder)"
            direction="ltr"
          />

          <!-- Phone -->
          <ItemField
            :label="t(fieldMessages.phone)"
            type="tel"
            input
            v-model="form.phone"
            :maxlength="MAX_PHONE_LENGTH"
            :placeholder="t(fieldMessages.phonePlaceholder)"
            direction="auto"
          />

          <!-- Address -->
          <ItemField
            :label="t(fieldMessages.addressLine1)"
            type="text"
            input
            v-model="form.address_line1"
            :maxlength="MAX_ADDRESS_LINE_LENGTH"
            :placeholder="t(fieldMessages.addressLine1Placeholder)"
            direction="auto"
          />

          <ItemField
            :label="t(fieldMessages.addressLine2)"
            type="text"
            input
            v-model="form.address_line2"
            :maxlength="MAX_ADDRESS_LINE_LENGTH"
            :placeholder="t(fieldMessages.addressLine2Placeholder)"
            direction="auto"
          />

          <ItemField
            :label="t(fieldMessages.city)"
            type="text"
            input
            v-model="form.city"
            :maxlength="MAX_CITY_LENGTH"
            :placeholder="t(fieldMessages.cityPlaceholder)"
            direction="auto"
          />

          <ItemField
            :label="t(fieldMessages.postalCode)"
            type="text"
            input
            v-model="form.postal_code"
            :maxlength="MAX_POSTAL_CODE_LENGTH"
            :placeholder="t(fieldMessages.postalCodePlaceholder)"
            direction="auto"
          />

          <ItemField
            :label="t(fieldMessages.country)"
            type="text"
            input
            v-model="form.country"
            :maxlength="MAX_COUNTRY_LENGTH"
            :placeholder="t(fieldMessages.countryPlaceholder)"
            direction="auto"
          />
        </section>
      </main>

      <footer>
        <Button variant="outline" @click="emit('close')">{{ t(commonMessages.cancel) }}</Button>
        <Button type="submit">{{ t(commonMessages.create) }}</Button>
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
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-top: 0.5rem;
  width: 100%;
}

header > h2 {
  font-size: 1.5rem;
  font-family: var(--font-geo);
  text-align: center;
  width: 100%;
}

main {
  color: var(--color-text-secondary);
  line-height: 1.5rem;
  width: 100%;
}

footer {
  display: flex;
  justify-content: flex-end;
  gap: 0.75rem;
  width: 100%;

  /* Pinned inside the modal's scrollport so the buttons stay visible while
     content scrolls underneath; the opaque background masks passing fields.
     The modal shell has no bottom padding — this footer owns the modal's
     bottom spacing, so padding-bottom keeps the pinned background flush
     with the shell's bottom edge */
  position: sticky;
  bottom: 0;
  padding-bottom: 1.5rem;
  background-color: var(--color-bg);
}

.identity-fields-section {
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

.select-field {
  display: flex;
  flex-direction: column;
  padding: 1rem 1.5rem;
  overflow: hidden;
  border: 1px solid var(--color-border);
  transition:
    box-shadow 0.2s ease,
    border-color 0.2s ease;

  > h2 {
    font-weight: 400;
    font-size: 0.875rem;
    color: var(--color-accent-muted);
    margin-bottom: 0.25rem;
  }

  &:focus-within {
    box-shadow: inset 0 0 0 2px var(--color-accent);
  }

  @supports (corner-shape: squircle) {
    corner-shape: squircle;
  }
}
</style>
