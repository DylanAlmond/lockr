<script setup lang="ts">
import { Minus, Square, SquaresUnite, X } from '@lucide/vue';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { onMounted, onUnmounted, ref, useAttrs } from 'vue';
import { detectPlatform } from '../../util/platform';
import { commonMessages, navMessages, t } from '../../i18n';

interface Props {
  /** The app shell's sidebar owns the inline-start edge reservation. */
  withSidebar?: boolean;
}

withDefaults(defineProps<Props>(), { withSidebar: false });

const appWindow = getCurrentWindow();

const platform = detectPlatform();
const isMacOS = platform === 'macos';
// Platform chrome is physical, not direction-owned: macOS traffic lights stay
// top-left, Windows/Linux controls stay top-right.
const controlsSide = isMacOS ? 'left' : 'right';

const isMaximized = ref(false);

defineOptions({ inheritAttrs: false });

let unlisten: (() => void) | undefined;

async function refreshMaximizedState() {
  isMaximized.value = await appWindow.isMaximized();
}

// Native attrs (class, aria-*, name, form, title, etc.) forward to the root <nav>
const attrs = useAttrs();

onMounted(async () => {
  await refreshMaximizedState();
  // Keep icon in sync when maximized/restored via dblclick, OS shortcuts, etc.
  unlisten = await appWindow.onResized(() => {
    refreshMaximizedState();
  });
});

onUnmounted(() => {
  unlisten?.();
});
</script>

<template>
  <nav
    v-bind="attrs"
    class="title-bar"
    :class="[
      `title-bar--${platform}`,
      `title-bar--controls-${controlsSide}`,
      { 'title-bar--with-sidebar': withSidebar }
    ]"
    :data-platform="platform"
    :data-window-controls-side="controlsSide"
    data-tauri-drag-region
  >
    <div class="title-bar-content" data-tauri-drag-region>
      <slot />
    </div>

    <!-- Physical LTR island: button order stays minimize/maximize/close. -->
    <div
      class="window-button-container"
      :class="{ 'window-button-container--macos': isMacOS }"
      dir="ltr"
    >
      <button
        type="button"
        class="window-button window-button--minimize"
        data-window-action="minimize"
        :aria-label="t(navMessages.windowMinimize)"
        @click="appWindow.minimize()"
      >
        <Minus :size="16" />
      </button>

      <button
        type="button"
        class="window-button window-button--maximize"
        data-window-action="maximize"
        :aria-label="t(navMessages.windowMaximize)"
        @click="appWindow.toggleMaximize()"
      >
        <SquaresUnite v-if="isMaximized" :size="16" />
        <Square v-else :size="16" />
      </button>

      <button
        type="button"
        class="window-button window-button--close"
        data-window-action="close"
        :aria-label="t(commonMessages.close)"
        @click="appWindow.close()"
      >
        <X :size="18" />
      </button>
    </div>
  </nav>
</template>

<style scoped>
.title-bar {
  display: flex;
  justify-content: end;
  column-span: all;
  box-sizing: border-box;

  width: 100%;
  height: 4rem;

  padding-block: 0.75rem;
  padding-inline: 1rem 0.5rem;

  border-bottom: 1px solid var(--color-border);
  overflow: hidden;
}

.title-bar-content {
  display: flex;
  flex: 1;
  justify-content: end;
  gap: 1.5rem;
  min-width: 0;
}

/* Platform-controlled reservations: the controls are pinned to the window
   edge, so the content box leaves the platform strip clear. */
.title-bar--controls-left {
  padding-left: 4.75rem;
}

/* In the shell the sidebar header sits under the macOS left cluster; in RTL
   the titlebar moves to the physical left edge and takes the reservation. */
.title-bar--with-sidebar.title-bar--controls-left {
  padding-left: 1rem;
}

[dir='rtl'] .title-bar--with-sidebar.title-bar--controls-left {
  padding-left: 4.75rem;
}

.title-bar--controls-right {
  padding-right: 9.75rem;
}

[dir='rtl'] .title-bar--with-sidebar.title-bar--controls-right {
  padding-right: 0.5rem;
}

.window-button-container {
  position: fixed;
  top: 0.75rem;
  right: 0.5rem;
  z-index: 20;

  display: flex;
  flex-shrink: 0;

  height: 2.5rem;

  .window-button {
    display: flex;
    justify-content: center;
    align-items: center;

    border: none;
    outline: none;
    cursor: pointer;

    background-color: var(--color-bg);

    width: 2.5rem;
    height: 100%;

    color: var(--color-text-muted);

    border-radius: 4px;

    transition: all 0.3s ease;

    &:disabled {
      opacity: 0.5;
      cursor: not-allowed;
    }
  }
}

.window-button-container:not(.window-button-container--macos) {
  .window-button {
    &:hover {
      background-color: var(--color-hover);
    }

    &:focus-visible {
      background-color: var(--color-hover);
    }
  }
}

/* macOS traffic lights: pin to the physical top-left and draw circular
   controls. The cluster remains an LTR island for stable button order. */
.window-button-container--macos {
  top: 0;
  right: auto;
  left: 0;

  align-items: center;
  gap: 0.5rem;

  box-sizing: border-box;
  height: 4rem;
  padding-left: 1rem;

  .window-button {
    width: 0.75rem;
    height: 0.75rem;
    padding: 0;

    border-radius: 9999px;

    background-color: var(--color-border);
    color: rgb(0 0 0 / 0.65);

    svg {
      width: 0.625rem;
      height: 0.625rem;
      opacity: 0;
      transition: opacity 0.15s ease;
    }

    &:hover,
    &:focus-visible {
      svg {
        opacity: 1;
      }
    }

    &:focus-visible {
      outline: 2px solid var(--color-accent);
      outline-offset: 2px;
    }
  }

  .window-button--minimize {
    background-color: #febc2e;
  }

  .window-button--maximize {
    background-color: #28c840;
  }

  .window-button--close {
    background-color: #ff5f57;
  }
}
</style>
