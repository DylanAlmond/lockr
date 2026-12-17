<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { ChevronRight } from '@lucide/vue';
import Button from '../ui/Button.vue';
import TagList from '../ui/TagList.vue';
import {
  actionMessages,
  commonMessages,
  fieldMessages,
  getIntl,
  isolate,
  itemsMessages,
  locale,
  t
} from '../../i18n';
import { formatDateTime, toLocaleUpperCase } from '../../util/format.ts';
import ItemField from '../ui/ItemField.vue';
import IconUpload from '../ui/IconUpload.vue';
import useAppStore from '../../stores/appStore.ts';
import {
  MAX_ADDRESS_LINE_LENGTH,
  MAX_CITY_LENGTH,
  MAX_COUNTRY_LENGTH,
  MAX_EMAIL_LENGTH,
  MAX_IDENTITY_FULL_NAME_LENGTH,
  MAX_PHONE_LENGTH,
  MAX_POSTAL_CODE_LENGTH
} from '../../util/limits.ts';

const route = useRoute();
const router = useRouter();
const { state, updateActiveItem } = useAppStore();

const identity = computed(() =>
  state.activeItem?.kind === 'identity' ? state.activeItem : null
);

const displayLabel = computed(
  () => identity.value?.display_name || identity.value?.full_name || t(commonMessages.untitled)
);

const displayInitial = computed(() =>
  toLocaleUpperCase(displayLabel.value[0] ?? '', locale.value)
);

const lastEdited = computed(() =>
  identity.value ? formatDateTime(getIntl(), identity.value.updated_at) : ''
);

interface IdentityForm {
  icon: string | null;
  full_name: string;
  email: string | null;
  phone: string | null;
  address_line1: string | null;
  address_line2: string | null;
  city: string | null;
  postal_code: string | null;
  country: string | null;
  tags: string[];
}

const form = ref<IdentityForm>({
  icon: null,
  full_name: '',
  email: null,
  phone: null,
  address_line1: null,
  address_line2: null,
  city: null,
  postal_code: null,
  country: null,
  tags: []
});

// Sync local form state whenever the globally active identity changes
watch(
  () => identity.value,
  (nextIdentity) => {
    if (nextIdentity) {
      form.value = {
        icon: nextIdentity.icon,
        full_name: nextIdentity.full_name,
        email: nextIdentity.email,
        phone: nextIdentity.phone,
        address_line1: nextIdentity.address_line1,
        address_line2: nextIdentity.address_line2,
        city: nextIdentity.city,
        postal_code: nextIdentity.postal_code,
        country: nextIdentity.country,
        tags: [...nextIdentity.tags]
      };
    }
  },
  { immediate: true }
);

function navigateToDetails() {
  router.push({
    name: route.name as string,
    params: { ...route.params, mode: undefined },
    query: route.query
  });
}

async function handleSave() {
  if (!identity.value) return;

  const success = await updateActiveItem({
    icon: form.value.icon,
    tags: form.value.tags,
    data: {
      kind: 'identity',
      full_name: form.value.full_name,
      email: form.value.email,
      phone: form.value.phone,
      address_line1: form.value.address_line1,
      address_line2: form.value.address_line2,
      city: form.value.city,
      postal_code: form.value.postal_code,
      country: form.value.country
    }
  });

  if (success) navigateToDetails();
}
</script>

<template>
  <!-- Empty -->
  <div v-if="!identity" class="wrapper">{{ t(itemsMessages.identityNotFound) }}</div>

  <!-- Edit Mode -->
  <div v-else class="wrapper">
    <header>
      <span class="editmode-label">{{ t(commonMessages.editing) }}</span>

      <nav class="header-toolbar">
        <Button variant="solid" size="small" @click="navigateToDetails">
          {{ t(commonMessages.cancel) }}
        </Button>
        <Button size="small" @click="handleSave">{{ t(commonMessages.save) }}</Button>
      </nav>
    </header>

    <main class="thin-scrollbar">
      <section class="descriptor-section">
        <IconUpload
          v-model="form.icon"
          :fallback-text="displayInitial"
          :aria-label="t(actionMessages.uploadIdentityIcon)"
        />
      </section>

      <section class="identity-fields-section">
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

      <section class="tags-section">
        <h2>{{ t(fieldMessages.tags) }}</h2>

        <TagList v-model="form.tags" editable />
      </section>

      <section class="timestamp-section">
        <ChevronRight :size="20" class="dir-icon" />
        <span>{{ t(commonMessages.lastEdited, { date: isolate(lastEdited) }) }}</span>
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
  background-color: #efecf9;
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

.editmode-label {
  font-family: var(--font-ui);
  font-size: 1.25rem;
  font-weight: 500;
  color: var(--color-accent-muted);
}
</style>
