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
  MAX_NOTE_BODY_LENGTH,
  MAX_NOTE_TITLE_LENGTH
} from '../../util/limits.ts';

const route = useRoute();
const router = useRouter();
const { state, updateActiveItem } = useAppStore();

const note = computed(() =>
  state.activeItem?.kind === 'note' ? state.activeItem : null
);

const displayLabel = computed(
  () => note.value?.display_name || note.value?.title || t(commonMessages.untitled)
);

const displayInitial = computed(() =>
  toLocaleUpperCase(displayLabel.value[0] ?? '', locale.value)
);

const lastEdited = computed(() =>
  note.value ? formatDateTime(getIntl(), note.value.updated_at) : ''
);

const form = ref<{
  icon: string | null;
  title: string | null;
  body: string;
  tags: string[];
}>({
  icon: null,
  title: null,
  body: '',
  tags: []
});

// Sync local form state whenever the globally active note changes
watch(
  () => note.value,
  (newNote) => {
    if (newNote) {
      form.value = {
        icon: newNote.icon,
        title: newNote.title,
        body: newNote.body,
        tags: [...newNote.tags]
      };
    }
  },
  { immediate: true }
);

function handleCancel() {
  router.push({
    name: route.name as string,
    params: { ...route.params, mode: undefined },
    query: route.query
  });
}

async function handleSave() {
  if (!note.value) return;

  const success = await updateActiveItem({
    icon: form.value.icon,
    tags: form.value.tags,
    data: {
      kind: 'note',
      title: form.value.title,
      body: form.value.body
    }
  });

  if (success) {
    router.push({
      name: route.name as string,
      params: { ...route.params, mode: undefined },
      query: route.query
    });
  }
}
</script>

<template>
  <!-- Empty -->
  <div v-if="!note" class="wrapper">{{ t(itemsMessages.noteNotFound) }}</div>

  <!-- Edit Mode -->
  <div v-else class="wrapper">
    <header>
      <span class="editmode-label">{{ t(commonMessages.editing) }}</span>

      <nav class="header-toolbar">
        <Button variant="solid" size="small" @click="handleCancel">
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
          :aria-label="t(actionMessages.uploadNoteIcon)"
        />
      </section>

      <section class="note-fields-section">
        <!-- Title -->
        <ItemField
          :label="t(fieldMessages.title)"
          type="text"
          input
          v-model="form.title"
          :maxlength="MAX_NOTE_TITLE_LENGTH"
          :placeholder="t(commonMessages.noValue)"
          direction="auto"
        />

        <!-- Body -->
        <div class="body-field">
          <div class="field-meta">
            <h2>{{ t(fieldMessages.body) }}</h2>
            <textarea
              v-model="form.body"
              dir="auto"
              class="body-input"
              :maxlength="MAX_NOTE_BODY_LENGTH"
              rows="10"
              :placeholder="t(commonMessages.noValue)"
            ></textarea>
          </div>
        </div>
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

.note-fields-section {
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

.body-field {
  display: flex;
  align-items: center;
  gap: 1rem;
  padding: 1rem 1.5rem;
  overflow: hidden;
  border: 1px solid var(--color-border);
  transition:
    box-shadow 0.2s ease,
    border-color 0.2s ease;

  &:focus-within {
    box-shadow: inset 0 0 0 2px var(--color-accent);
  }

  @supports (corner-shape: squircle) {
    corner-shape: squircle;
  }
}

.field-meta {
  flex: 1;
  min-width: 0;

  > h2 {
    font-weight: 400;
    font-size: 0.875rem;
    color: var(--color-accent-muted);
    margin-bottom: 0.25rem;
  }
}

.body-input {
  display: block;
  width: 100%;
  font: inherit;
  color: var(--color-text);
  background: transparent;
  border: none;
  outline: none;
  padding: 0;
  margin: 0;
  resize: vertical;
  min-height: 10rem;
  white-space: pre-wrap;
}

.body-input::placeholder {
  color: var(--color-text-muted);
  opacity: 1;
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
