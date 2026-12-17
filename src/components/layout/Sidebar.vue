<script setup lang="ts">
import { RouterLink, useRoute, useRouter } from 'vue-router';
import Logo from '../../assets/logo-text.svg';
import { Clock, EllipsisVertical, KeyRound, LogOut, Plus, Settings, Star } from '@lucide/vue';
import { useUser } from '../../composables/useUser';
import Button from '../ui/Button.vue';
import Dropdown, { DropdownItem } from '../ui/Dropdown.vue';
import { useVault } from '../../composables/useVault';
import { computed, markRaw, onMounted, ref, watch } from 'vue';
import { Vault } from '../../types/index.ts';
import { useModal } from '../../composables/useModal.ts';
import VaultModal from '../ui/VaultModal.vue';
import DeleteVaultModal from '../ui/DeleteVaultModal.vue';
import useAppStore from '../../stores/appStore.ts';
import AboutAppModal from '../ui/AboutAppModal.vue';
import { safeIconUrl } from '../../util/safeIcon.ts';
import { detectPlatform } from '../../util/platform.ts';
import { commonMessages, locale, navMessages, t } from '../../i18n';
import { toLocaleUpperCase } from '../../util/format.ts';

const platform = detectPlatform();
const route = useRoute();
const router = useRouter();
const { user, logout } = useUser();
const { getUnlockedVaults } = useVault();
const { openModal } = useModal();
const { state } = useAppStore();

const vaults = ref<Vault[]>([]);

function userInitial(name?: string | null): string {
  const label = name || t(commonMessages.noUser);
  return toLocaleUpperCase(label[0] ?? '', locale.value);
}

const userName = computed(() => user.value?.name || t(commonMessages.noUser));

const navItems = computed(() => [
  { icon: KeyRound, title: t(navMessages.allItems), filter: undefined },
  { icon: Star, title: t(navMessages.favourites), filter: 'favourites' },
  { icon: Clock, title: t(navMessages.recentlyAccessed), filter: 'recently-accessed' }
]);

const topMenu = computed<DropdownItem[]>(() => [
  {
    label: t(navMessages.logout),
    onSelect: () => logout()
  },
  {
    label: t(navMessages.settings),
    onSelect: () => router.push({ name: 'settings' })
  },
  {
    label: t(navMessages.about),
    onSelect: () => {
      openModal(markRaw(AboutAppModal), { onClose: () => {}, onConfirm: () => {} });
    }
  }
]);

// Helper to determine if a nav item is strictly active based on the query parameter
function isNavActive(filter: string | undefined) {
  return route.name === 'all-items' && (route.query.filter as string | undefined) === filter;
}

async function refreshVaults() {
  vaults.value = await getUnlockedVaults();

  // A deleted vault takes its route with it; leave the panel rather than
  // showing an empty vault that no longer exists.
  const current = route.params.vaultId as string | undefined;
  if (current && !vaults.value.some((vault) => vault.id === current)) {
    router.replace({ name: 'all-items' });
  }
}

function openCreateVaultModal(event: Event) {
  event.preventDefault();
  event.stopPropagation();

  openModal(markRaw(VaultModal), {
    vault: null,
    onClose: () => {},
    onConfirm: () => {}
  });
}

function vaultMenuItems(vault: Vault): DropdownItem[] {
  return [
    {
      label: t(navMessages.editVault),
      onSelect: () => {
        openModal(markRaw(VaultModal), {
          vault,
          onClose: () => {},
          onConfirm: () => {}
        });
      }
    },
    {
      label: t(navMessages.deleteVault),
      onSelect: () => {
        openModal(markRaw(DeleteVaultModal), { vault });
      }
    }
  ];
}

watch(() => state.vaultMutationCount, refreshVaults);

onMounted(refreshVaults);
</script>

<template>
  <header class="sidebar" :data-platform="platform">
    <div
      class="logo-container"
      :class="{ 'logo-container--controls-left': platform === 'macos' }"
      data-tauri-drag-region
    >
      <Logo />

      <Dropdown :list="topMenu" #trigger="{ triggerProps }">
        <Button
          :aria-label="t(navMessages.vaultOptions)"
          icon-only
          variant="label"
          size="small"
          :icon-component="EllipsisVertical"
          v-bind="triggerProps"
        />
      </Dropdown>
    </div>

    <div class="user-profile">
      <div class="user-info">
        <div class="user-icon">
          <img
            v-if="safeIconUrl(user?.icon)"
            :src="safeIconUrl(user?.icon) ?? undefined"
            :alt="t(navMessages.userIconAlt)"
            class="icon-image"
          />
          <span v-else class="icon-text"> {{ userInitial(user?.name) }} </span>
        </div>
        <span class="user-name" dir="auto">{{ userName }}</span>
      </div>

      <Button
        :aria-label="t(navMessages.logout)"
        icon-only
        variant="label"
        size="small"
        :icon-component="LogOut"
        :icon-props="{ class: 'dir-icon' }"
        @click="logout"
      />
    </div>

    <nav class="sidebar-nav thin-scrollbar">
      <ul class="link-list">
        <li v-for="item in navItems" :key="item.title">
          <RouterLink
            :to="{ name: 'all-items', query: item.filter ? { filter: item.filter } : {} }"
            class="nav-link"
            :class="{ active: isNavActive(item.filter) }"
          >
            <component :is="item.icon" :size="20" aria-hidden="true" />
            <span>{{ item.title }}</span>
          </RouterLink>
        </li>
      </ul>

      <div class="vaults-container" open>
        <header class="vaults-header">
          <span>{{ t(navMessages.myVaults) }}</span>
          <Button
            :icon-component="Plus"
            variant="neon"
            size="xs"
            :aria-label="t(navMessages.newVault)"
            @click="openCreateVaultModal"
          >
            {{ t(navMessages.add) }}
          </Button>
        </header>

        <ul class="link-list">
          <li v-for="vault in vaults" :key="vault.id" class="vault-item">
            <RouterLink
              :to="{ name: 'vault', params: { vaultId: vault.id } }"
              class="nav-link"
              active-class="active"
            >
              <span
                class="vault-indicator"
                :style="{ backgroundColor: vault.color }"
                aria-hidden="true"
              ></span>
              <span dir="auto">{{ vault.name }}</span>
            </RouterLink>

            <Dropdown class="vault-menu" :list="vaultMenuItems(vault)" #trigger="{ triggerProps }">
              <Button
                :aria-label="t(navMessages.vaultOptions)"
                icon-only
                variant="label"
                size="small"
                :icon-component="EllipsisVertical"
                v-bind="triggerProps"
              />
            </Dropdown>
          </li>
        </ul>
      </div>

      <RouterLink
        to="/settings"
        class="nav-link settings-link"
        :aria-label="t(navMessages.settings)"
        :class="{ active: route.path.startsWith('/settings') }"
      >
        <Settings :size="20" aria-hidden="true" />

        <span>{{ t(navMessages.settings) }}</span>
      </RouterLink>
    </nav>
  </header>
</template>

<style scoped>
.sidebar {
  display: flex;
  flex-direction: column;

  width: 17.5rem;
  height: 100%;

  background: var(--color-bg-nav);

  border-inline-end: 1px solid var(--color-border);
}

.logo-container {
  display: flex;
  align-items: center;
  justify-content: space-between;
  box-sizing: border-box;
  width: 100%;
  height: 4rem;

  padding: 0.75rem;
  padding-inline-end: 0.5rem;
}

/* macOS traffic lights are pinned to the physical top-left, over the sidebar
   header in LTR. RTL moves the sidebar to the right edge, so the reservation
   moves to the titlebar instead. */
.logo-container--controls-left {
  padding-left: 4.75rem;
}

[dir='rtl'] .logo-container--controls-left {
  padding-left: 0.75rem;
}

/* Windows/Linux controls stay top-right; in RTL the sidebar is under them. */
[dir='rtl'] .sidebar:not([data-platform='macos']) .logo-container {
  padding-right: 9.75rem;
}

.user-profile {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;

  padding: 0.5rem;
  padding-top: 0.125rem;
  padding-bottom: 0.25rem;
}

.user-info {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  flex: 1;
  min-width: 0;
  padding: 0.25rem;
}

.user-icon {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 3rem;
  height: 3rem;
  aspect-ratio: 1/1;

  font-size: 1.25rem;
  font-family: var(--font-geo);
  font-weight: 500;
  background-color: var(--color-accent-hover);
  color: var(--color-accent);

  border-radius: 0.375rem;

  .icon-image {
    width: 100%;
    height: 100%;
    object-fit: cover;
    border-radius: 0.375rem;
  }

  .icon-text {
    pointer-events: none;
  }
}

.user-name {
  font-size: 1.125rem;
  font-family: var(--font-geo);
  font-weight: 500;

  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.sidebar-nav {
  display: flex;
  flex-direction: column;
  gap: 2rem;
  padding: 1rem 0.5rem;
  flex: 1;
  overflow-y: auto;
}

.link-list {
  display: flex;
  flex-direction: column;
  list-style: none;
}

.vault-item {
  display: flex;
  align-items: center;
  gap: 0.25rem;
  border-radius: 0.75rem;

  transition:
    background-color 0.2s ease,
    color 0.2s ease;

  .nav-link {
    flex: 1;
    min-width: 0;

    &:hover,
    &.active {
      background-color: transparent;
      color: inherit;
    }

    span {
      overflow-y: visible;
      white-space: nowrap;
      text-overflow: ellipsis;
    }
  }

  &:hover {
    background-color: var(--color-hover);
  }

  &:has(.nav-link.active) {
    background-color: var(--color-accent-hover);
  }

  @supports (corner-shape: squircle) {
    corner-shape: squircle;
    border-radius: 1.5rem;
  }

  &:deep(.vault-menu) {
    opacity: 0;
    transition: opacity 0.15s ease;
  }

  @media (hover: hover) {
    &:has(.nav-link.active):deep(.vault-menu),
    &:hover :deep(.vault-menu),
    &:focus-within :deep(.vault-menu) {
      opacity: 1;
    }
  }
}

.vault-item :deep(.vault-menu) {
  flex-shrink: 0;
  margin-inline-end: 0.5rem;
}

.vaults-container[open] .vaults-chevron {
  transform: rotate(180deg);
}

.vaults-chevron {
  transition: transform 0.25s ease;
}

.vaults-header {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  padding-block: 0.5rem;
  padding-inline: 1rem 0.5rem;
  box-sizing: border-box;
  cursor: pointer;

  border-radius: 0.375rem;

  transition: box-shadow 0.2s ease;

  > svg {
    color: var(--color-text-tertiary);
  }

  button {
    margin-inline-start: auto;
  }

  &:focus-visible {
    outline: none;
    box-shadow: inset 0 0 0 2px var(--color-accent);
  }

  /* Corner smoothing */
  @supports (corner-shape: squircle) {
    corner-shape: squircle;
    border-radius: 1.5rem;
  }
}

.nav-link {
  appearance: none;
  border: none;
  outline: none;

  display: inline-flex;
  align-items: center;
  flex-shrink: 0;
  gap: 0.75rem;

  width: 100%;
  height: 2.75rem;
  padding: 0.5rem 1rem;
  box-sizing: border-box;

  position: relative;
  overflow: hidden;
  text-decoration: none;

  cursor: pointer;
  user-select: none;

  font: inherit;
  font-size: 0.875rem;
  line-height: 1;
  color: inherit;

  border-radius: 0.75rem;

  transition: all 0.2s ease;

  > span {
    @supports (text-box-trim: trim-both) {
      text-box-trim: trim-both;
      text-box-edge: cap alphabetic;
    }
  }

  &:hover {
    background-color: var(--color-hover);
  }

  &.active {
    background-color: var(--color-accent-hover);

    & > svg {
      color: var(--color-accent-muted);
    }
  }

  &:focus-visible {
    outline: none;
    box-shadow: inset 0 0 0 2px var(--color-accent);
  }

  /* Corner smoothing */
  @supports (corner-shape: squircle) {
    corner-shape: squircle;
    border-radius: 1.5rem;
  }
}

.settings-link {
  margin-top: auto;
}

.vault-indicator {
  width: 0.75rem;
  height: 0.75rem;
  aspect-ratio: 1;
  border-radius: 0.25rem;
}
</style>
