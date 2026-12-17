<script setup lang="ts">
import {
  ArrowLeft,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  KeyRound,
  Plus,
  Search,
  Vault
} from '@lucide/vue';
import Input from '../ui/Input.vue';
import AppShell from './AppShell.vue';
import Button from '../ui/Button.vue';
import { useRouterHistory } from '../../composables/useRouterHistory.ts';
import { useRoute, useRouter } from 'vue-router';
import { useSearch } from '../../composables/useSearch.ts';
import Dropdown, { DropdownItem } from '../ui/Dropdown.vue';
import { ref, computed, markRaw, watch } from 'vue';
import { useModal } from '../../composables/useModal.ts';
import NewItemModal from '../ui/NewItemModal.vue';
import VaultModal from '../ui/VaultModal.vue';
import { MAX_SEARCH_QUERY_LENGTH } from '../../util/limits.ts';
import { navMessages, t } from '../../i18n';

const route = useRoute();
const router = useRouter();

const { canGoBack, canGoForward, goBack, goForward } = useRouterHistory(router);

const { searchQuery } = useSearch();
const { openModal } = useModal();

// Derive edit state directly from the URL
const isEditing = computed(() => route.params.mode === 'edit');

const hasSelectedItem = computed(() => !!route.params.itemId);

const isPanelOpen = ref(hasSelectedItem.value);

const togglePanel = () => {
  isPanelOpen.value = !isPanelOpen.value;
};

watch(
  () => route.params.itemId,
  (itemId) => {
    isPanelOpen.value = !!itemId;
  }
);

const createMenuItems = computed<DropdownItem[]>(() => [
  {
    label: t(navMessages.newVault),
    icon: Vault,
    onSelect: () => {
      openModal(markRaw(VaultModal), {
        vault: null,
        onClose: () => {},
        onConfirm: () => {}
      });
    }
  },
  {
    label: t(navMessages.newItem),
    icon: KeyRound,
    onSelect: () => {
      openModal(NewItemModal, {
        onClose: () => {}
      });
    }
  }
]);
</script>

<template>
  <AppShell>
    <template #titlebar>
      <div class="nav-button-container">
        <Button
          name="navigate-back"
          :aria-label="t(navMessages.back)"
          variant="label"
          :icon-component="ArrowLeft"
          :icon-props="{ class: 'dir-icon' }"
          icon-only
          :disabled="!canGoBack"
          @click="goBack"
        />

        <Button
          name="navigate-forward"
          :aria-label="t(navMessages.forward)"
          variant="label"
          :icon-component="ArrowRight"
          :icon-props="{ class: 'dir-icon' }"
          icon-only
          :disabled="!canGoForward"
          @click="goForward"
        />
      </div>

      <Input
        :disabled="isEditing"
        class="nav-search"
        name="nav-search"
        type="search"
        dir="auto"
        v-model="searchQuery"
        :maxlength="MAX_SEARCH_QUERY_LENGTH"
        :icon-component="Search"
        :placeholder="t(navMessages.searchPlaceholder)"
      />

      <Dropdown :list="createMenuItems" #trigger="{ triggerProps }">
        <Button
          name="Create"
          variant="accent"
          :icon-component="Plus"
          :disabled="isEditing"
          v-bind="triggerProps"
        >
          {{ t(navMessages.add) }}
        </Button>
      </Dropdown>
    </template>

    <div
      class="items-content"
      :class="{
        'has-selection': hasSelectedItem,
        'panel-open': isPanelOpen
      }"
    >
      <main>
        <router-view name="list" />
      </main>

      <aside :class="{ 'is-open': isPanelOpen }">
        <Button
          v-if="hasSelectedItem"
          class="panel-toggle"
          name="toggle-panel"
          :aria-label="isPanelOpen ? t(navMessages.hideDetails) : t(navMessages.showDetails)"
          variant="outline"
          :icon-component="isPanelOpen ? ChevronRight : ChevronLeft"
          :icon-props="{ class: 'dir-icon' }"
          icon-only
          @click="togglePanel"
        />

        <div class="panel-content">
          <router-view name="panel" />
        </div>
      </aside>
    </div>
  </AppShell>
</template>

<style scoped>
.items-content {
  position: relative;
  display: grid;
  grid-template-columns: 440px minmax(0, 1fr);
  grid-template-rows: minmax(0, 1fr);

  flex: 1;
  min-height: 0;
  overflow: hidden;
}

.items-content > main {
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
}

.items-content > aside {
  position: relative;

  display: flex;
  flex-direction: column;

  min-width: 0;
  min-height: 0;

  background: var(--color-bg);
  border-inline-start: 1px solid var(--color-border);
}

.panel-content {
  display: flex;
  flex: 1;
  min-width: 0;
  min-height: 0;
  overflow: auto;
}

.panel-toggle {
  display: none;

  position: absolute;
  top: 50%;
  inset-inline-start: 0;

  width: 28px;
  height: 48px;

  transform: translate(-100%, -100%);

  align-items: center;
  justify-content: center;
  z-index: 11;

  background-color: var(--color-bg);

  border-start-end-radius: 0;
  border-end-end-radius: 0;
}

/* Physical-only layer: the horizontal transform sign has no logical form. */
[dir='rtl'] .panel-toggle {
  transform: translate(100%, -100%);
}

/*
 * Desktop:
 * The panel is part of the normal layout.
 */
.items-content.has-selection {
  grid-template-columns: minmax(360px, 440px) minmax(480px, 1fr);
}

/*
 * Small desktop:
 * The panel becomes a slide-over.
 */
@media (max-width: 1140px) {
  .items-content {
    display: block;
  }

  .items-content > main {
    width: 100%;
    height: 100%;
  }

  .items-content > aside {
    position: absolute;
    inset-block: 0;
    inset-inline-start: auto;
    inset-inline-end: 0;

    width: fit-content;
    height: 100%;

    z-index: 10;

    background: var(--color-bg);
    border-inline-start: 1px solid var(--color-border);

    box-shadow: -8px 0 24px rgb(0 0 0 / 0.12);

    transform: translateX(100%);
    transition: transform 0.5s cubic-bezier(0.22, 1, 0.36, 1);
  }

  .items-content > aside.is-open {
    transform: translateX(0);
  }

  /* Physical-only layer: shadow direction and closed/open translateX sign. */
  [dir='rtl'] .items-content > aside {
    box-shadow: 8px 0 24px rgb(0 0 0 / 0.12);
    transform: translateX(-100%);
  }

  [dir='rtl'] .items-content > aside.is-open {
    transform: translateX(0);
  }

  .panel-toggle {
    display: flex;
  }
}

.nav-button-container {
  display: flex;
  flex-shrink: 0;
}

.nav-search {
  min-width: 0;
  flex-shrink: 1;
}
</style>
