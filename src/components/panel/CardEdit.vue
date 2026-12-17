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
import { useVault } from '../../composables/useVault.ts';
import { useDraftTeardown } from '../../composables/useDraftTeardown.ts';
import { cardNumberLast4, cardSecretMask, type CardSecretKey } from '../../util/secrets.ts';
import {
  MAX_CARD_BRAND_LENGTH,
  MAX_CARDHOLDER_NAME_LENGTH,
  MAX_SECRET_VALUE_LENGTH
} from '../../util/limits.ts';

const route = useRoute();
const router = useRouter();
const { state, updateActiveItem, setActiveItem } = useAppStore();
const { getItemSecret, updateItemSecret } = useVault();

const card = computed(() => (state.activeItem?.kind === 'card' ? state.activeItem : null));

const displayLabel = computed(
  () => card.value?.display_name || card.value?.cardholder_name || t(commonMessages.untitled)
);
const displayInitial = computed(() =>
  toLocaleUpperCase(displayLabel.value[0] ?? '', locale.value)
);

const lastEdited = computed(() =>
  card.value ? formatDateTime(getIntl(), card.value.updated_at) : ''
);

interface CardForm {
  icon: string | null;
  cardholder_name: string;
  brand: string | null;
  expiry_month: string;
  expiry_year: string;
  tags: string[];
}

const form = ref<CardForm>({
  icon: null,
  cardholder_name: '',
  brand: null,
  expiry_month: '',
  expiry_year: '',
  tags: []
});

// Secrets are fetched on focus: an unfocused field renders the stored
// value's structural mask as its displayed content (card numbers keep
// their real last 4), while focusing reveals the real value and blurring
// re-masks. Input type is always text so the mask structure is visible.
type SecretKey = CardSecretKey;

const SECRET_KEYS: SecretKey[] = ['card_number', 'security_code', 'pin'];

interface SecretState {
  /** Value as fetched ('' when the key has none); null until fetched */
  original: string | null;
  input: string;
  fetched: boolean;
}

function freshSecretStates(): Record<SecretKey, SecretState> {
  return {
    card_number: { original: null, input: '', fetched: false },
    security_code: { original: null, input: '', fetched: false },
    pin: { original: null, input: '', fetched: false }
  };
}

const secretStates = ref<Record<SecretKey, SecretState>>(freshSecretStates());
const focusedSecret = ref<SecretKey | null>(null);

/** Invalidates an in-flight fetch after a draft teardown. */
let draftGeneration = 0;

/** R-S3: drop every card secret draft without waiting for a save. */
function clearCardDraft() {
  draftGeneration += 1;
  secretStates.value = freshSecretStates();
  focusedSecret.value = null;
}

// R-S3: register before the card watcher, so a route+item change clears first.
useDraftTeardown(clearCardDraft);

async function onSecretFocus(key: SecretKey) {
  focusedSecret.value = key;
  const snap = secretStates.value[key];
  if (snap.fetched || !card.value) return;

  // The fetch may outlive this card's context or a draft teardown; discard.
  const targetId = card.value.id;
  const generation = draftGeneration;
  // A failed fetch leaves the state unfetched (re-focusing retries it),
  // which stays visually correct: placeholders and masks derive from the
  // payload's secrets_present, never from the fetch result. Null hence
  // means only 'no stored value', per the throwing lookups.
  let stored: string | null;
  try {
    stored = await getItemSecret(card.value.vault_id, card.value.id, key);
  } catch {
    return;
  }
  if (!card.value || card.value.id !== targetId || generation !== draftGeneration) return;

  const fresh = secretStates.value[key];
  fresh.original = stored ?? ''; // '' == this key has no stored value
  // Stamp the input only if the user hasn't typed while the fetch was in
  // flight: typed values win over the (just-learned) stored value, and the
  // save diff then holds against the now-known original
  if (!fresh.input) {
    fresh.input = stored ?? '';
  }
  fresh.fetched = true;
}

function onSecretBlur(key: SecretKey) {
  if (focusedSecret.value === key) {
    focusedSecret.value = null;
  }
}

/** Structural mask for a known-present card key. Card numbers keep the
 * real last 4 digits when known; other keys mask fully (the last 4
 * argument is ignored) — shorter-sourced callers pass their own last 4:
 * typed content for the input mask, the stored payload's derived last 4
 * before the field is fetched. */
function cardMask(key: SecretKey, last4: string | null): string {
  return cardSecretMask(key, true, last4) ?? '';
}

/** Last 4 for the input mask: real digits derived from typed content for
 * the card number, null (full mask) for every other key. */
function inputLast4(key: SecretKey, content: string): string | null {
  return key === 'card_number' ? cardNumberLast4(content) : null;
}

function secretPresent(key: SecretKey): boolean {
  return !!card.value?.secrets_present.includes(key);
}

/** Input content: the real value while focused (including mid-typing),
 * otherwise the structural mask - or nothing for an absent key, leaving
 * the no-value placeholder visible. */
function secretDisplay(key: SecretKey): string {
  const s = secretStates.value[key];
  if (focusedSecret.value === key) return s.input;
  if (s.fetched) return s.input ? cardMask(key, inputLast4(key, s.input)) : '';
  return secretPresent(key) ? cardMask(key, card.value?.card_number_last4 ?? null) : '';
}

// Placeholder only surfaces when the displayed content is empty: a stored
// value shows its mask, a fetched-and-emptied field (the user is clearing
// it) and absent keys show the no-value placeholder.
function secretPlaceholder(key: SecretKey): string {
  const s = secretStates.value[key];
  if (s.fetched && !s.input) return t(commonMessages.noValue);
  return secretPresent(key)
    ? cardMask(key, card.value?.card_number_last4 ?? null)
    : t(commonMessages.noValue);
}

// Sync local form state whenever the globally active card changes
watch(
  () => card.value,
  (nextCard) => {
    clearCardDraft();
    if (nextCard) {
      form.value = {
        icon: nextCard.icon,
        cardholder_name: nextCard.cardholder_name,
        brand: nextCard.brand,
        expiry_month: String(nextCard.expiry_month),
        expiry_year: String(nextCard.expiry_year),
        tags: [...nextCard.tags]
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
  if (!card.value) return;

  const month = Number(form.value.expiry_month);
  const year = Number(form.value.expiry_year);
  if (!Number.isInteger(month) || month < 1 || month > 12) return;
  if (!Number.isInteger(year) || year < 2000 || year > 9999) return;

  // Snapshot the secret states FIRST: pushing metadata replaces the
  // active item object, which re-triggers the reset watcher below and
  // would otherwise wipe the fetched values before the diff loop runs.
  const snapshot = SECRET_KEYS.map((key) => ({ key, ...secretStates.value[key] }));

  const success = await updateActiveItem({
    icon: form.value.icon,
    tags: form.value.tags,
    data: {
      kind: 'card',
      cardholder_name: form.value.cardholder_name,
      brand: form.value.brand,
      expiry_month: month,
      expiry_year: year
    }
  });
  if (!success) return;

  // Push only the secret fields the user actually opened and edited,
  // from the pre-save snapshot: typed → update; emptied from a value →
  // clear; unchanged → no call. Emptying a secret removes the value,
  // like any other field.
  let secretsTouched = false;
  for (const { key, original, input, fetched } of snapshot) {
    if (!fetched || !card.value) continue;

    const value = input.trim();
    if (value !== original) {
      await updateItemSecret(card.value.vault_id, card.value.id, key, value || null);
      secretsTouched = true;
    }
  }

  // Secret changes re-derive the payload (presence flags, last4); refresh
  // the active item so the details view shows the final state.
  if (secretsTouched && card.value) {
    await setActiveItem(card.value.id);
  }

  navigateToDetails();
}
</script>

<template>
  <!-- Empty -->
  <div v-if="!card" class="wrapper">{{ t(itemsMessages.cardNotFound) }}</div>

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
          :aria-label="t(actionMessages.uploadCardIcon)"
        />
      </section>

      <section class="card-fields-section">
        <!-- Cardholder Name -->
        <ItemField
          :label="t(fieldMessages.cardholderName)"
          type="text"
          required
          input
          v-model="form.cardholder_name"
          :maxlength="MAX_CARDHOLDER_NAME_LENGTH"
          :placeholder="t(fieldMessages.cardholderNamePlaceholder)"
          direction="auto"
        />

        <!-- Brand -->
        <ItemField
          :label="t(fieldMessages.brand)"
          type="text"
          input
          v-model="form.brand"
          :maxlength="MAX_CARD_BRAND_LENGTH"
          :placeholder="t(fieldMessages.brandPlaceholder)"
          direction="auto"
        />

        <!-- Expiry -->
        <ItemField
          :label="t(fieldMessages.expiryMonth)"
          type="text"
          input
          v-model="form.expiry_month"
          :placeholder="t(fieldMessages.expiryMonthPlaceholder)"
          direction="ltr"
        />

        <ItemField
          :label="t(fieldMessages.expiryYear)"
          type="text"
          input
          v-model="form.expiry_year"
          :placeholder="t(fieldMessages.expiryYearPlaceholder)"
          direction="ltr"
        />
      </section>

      <!-- Secret fields (no heading; value revealed only while focused) -->
      <section class="card-secret-section">
        <!-- Card Number: mask as displayed value, real value while focused -->
        <ItemField
          :label="t(fieldMessages.cardNumber)"
          type="text"
          input
          :maxlength="MAX_SECRET_VALUE_LENGTH"
          :model-value="secretDisplay('card_number')"
          :placeholder="secretPlaceholder('card_number')"
          direction="ltr"
          @update:model-value="(value) => (secretStates.card_number.input = value)"
          @focus="onSecretFocus('card_number')"
          @blur="onSecretBlur('card_number')"
        />

        <!-- Security Code -->
        <ItemField
          :label="t(fieldMessages.securityCode)"
          type="text"
          input
          :maxlength="MAX_SECRET_VALUE_LENGTH"
          :model-value="secretDisplay('security_code')"
          :placeholder="secretPlaceholder('security_code')"
          direction="ltr"
          @update:model-value="(value) => (secretStates.security_code.input = value)"
          @focus="onSecretFocus('security_code')"
          @blur="onSecretBlur('security_code')"
        />

        <!-- PIN -->
        <ItemField
          :label="t(fieldMessages.pin)"
          type="text"
          input
          :maxlength="MAX_SECRET_VALUE_LENGTH"
          :model-value="secretDisplay('pin')"
          :placeholder="secretPlaceholder('pin')"
          direction="ltr"
          @update:model-value="(value) => (secretStates.pin.input = value)"
          @focus="onSecretFocus('pin')"
          @blur="onSecretBlur('pin')"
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

.card-fields-section,
.card-secret-section {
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

.card-secret-section {
  display: flex;
  flex-direction: column;
  width: 100%;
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
