<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import Button from '../../components/ui/Button.vue';
import ErrorBanner from '../../components/ui/ErrorBanner.vue';
import Input from '../../components/ui/Input.vue';
import { useRoute, useRouter } from 'vue-router';
import { useUser } from '../../composables/useUser.ts';
import { LockOpen, Plus } from '@lucide/vue';
import { MAX_MASTER_PASSWORD_LENGTH } from '../../util/limits.ts';
import { User, LoginThrottleStatus } from '../../types/index.ts';
import { safeIconUrl } from '../../util/safeIcon.ts';
import { formatDuration } from '../../util/time.ts';
import { apiError } from '../../types/errors.ts';
import {
  authMessages,
  commonMessages,
  errorBannerMessages,
  isolate,
  locale,
  navMessages,
  t
} from '../../i18n/index.ts';
import { useErrorStore } from '../../stores/errorStore.ts';
import { toLocaleUpperCase } from '../../util/format.ts';
import { resolveDirection } from '../../util/direction.ts';

const { login, logout, getUsers, getLoginThrottle } = useUser();
const route = useRoute();
const router = useRouter();
const errorStore = useErrorStore();

const masterPassword = ref('');
const isLoading = ref(false);
const throttle = ref<LoginThrottleStatus | null>(null);
let throttleTimer: number | null = null;
let throttleSequence = 0;
let loginSequence = 0;

const isThrottled = computed(() => !!throttle.value?.locked);
// One remaining-seconds source for the label and the button. The wire carries
// only `retryAfterSecs`; the renderer localizes the copy and decrements the
// timer to drive both displays.
const remainingSeconds = computed(() =>
  Math.max(0, throttle.value?.retryAfterSecs ?? 0)
);
const countdownLabel = computed(() => formatDuration(remainingSeconds.value));
const preSubmitThrottleMessage = computed(() =>
  isThrottled.value
    ? t(errorBannerMessages.throttleCountdown, {
        duration: isolate(countdownLabel.value)
      })
    : ''
);

const availableUsers = ref<User[]>([]);
const usersLoaded = ref(false);
const selectedUser = ref<User | null>(null);

function userInitial(name?: string | null): string {
  const label = name || t(commonMessages.noUser);
  return toLocaleUpperCase(label[0] ?? '', locale.value);
}

const hasUser = computed(() => !!selectedUser.value);

const scrollContainer = ref<HTMLElement | null>(null);
let wheelTarget: HTMLElement | null = null;

watch(
  scrollContainer,
  (element) => {
    if (wheelTarget) {
      wheelTarget.removeEventListener('wheel', handleWheel);
      wheelTarget = null;
    }
    if (element) {
      // Non-passive so translating a vertical wheel into horizontal scroll can
      // cancel the page scroll.
      element.addEventListener('wheel', handleWheel, { passive: false });
      wheelTarget = element;
    }
  },
  { flush: 'post' }
);

onMounted(async () => {
  errorStore.clear();
  availableUsers.value = (await getUsers()) || [];
  usersLoaded.value = true;
  // The immediate watcher already refreshed the picker; only re-apply once
  // the profiles are available to resolve a `?user=` deep link.
  if (route.query.user) applyRouteUser();
});

onUnmounted(() => {
  if (wheelTarget) {
    wheelTarget.removeEventListener('wheel', handleWheel);
    wheelTarget = null;
  }
  throttleSequence += 1;
  clearThrottleTimer();
});

function clearThrottleTimer() {
  if (throttleTimer !== null) {
    window.clearInterval(throttleTimer);
    throttleTimer = null;
  }
}

/**
 * Apply the core's lockout state. The countdown is display-only; the backend
 * deadline is authoritative and re-checked on every login attempt.
 */
function applyThrottle(status: LoginThrottleStatus | null) {
  clearThrottleTimer();

  if (!status?.locked || status.retryAfterSecs <= 0) {
    throttle.value = null;
    return;
  }

  throttle.value = { ...status, locked: true };
  throttleTimer = window.setInterval(() => {
    if (!throttle.value) {
      clearThrottleTimer();
      return;
    }

    throttle.value = {
      ...throttle.value,
      retryAfterSecs: throttle.value.retryAfterSecs - 1
    };

    if (throttle.value.retryAfterSecs <= 0) {
      clearThrottleTimer();
      throttle.value = null;
    }
  }, 1000);
}

async function refreshThrottle() {
  const sequence = ++throttleSequence;

  // The lock is installation-wide, so the picker shows it too. The query does
  // not need a selected profile.
  const status = await getLoginThrottle();
  if (sequence !== throttleSequence) {
    return;
  }
  applyThrottle(status);
}

function applyRouteUser() {
  const userId = route.query.user;

  // Leaving a profile (or switching to another one) must not keep a failure
  // or a typed password from the previous screen. In-flight login results are
  // ignored through `loginSequence`.
  loginSequence += 1;
  errorStore.clear();
  masterPassword.value = '';
  isLoading.value = false;

  if (!userId) {
    selectedUser.value = null;
    void refreshThrottle();
    return;
  }

  const user = availableUsers.value.find((u) => u.id === userId) || null;
  selectedUser.value = user;

  // Wait for the profile list before deciding that a deep link is invalid;
  // `onMounted` re-applies once the list is available.
  if (!user && !usersLoaded.value) return;

  void refreshThrottle();
}

// Translate vertical wheel scroll into horizontal scroll. Modern RTL
// scrollLeft runs 0 at inline-start to -max at inline-end, so the delta is
// negated and explicitly clamped at both ends.
function handleWheel(e: WheelEvent) {
  const container = scrollContainer.value;
  if (!container || e.deltaY === 0) return;

  e.preventDefault();
  const isRtl = resolveDirection(container) === 'rtl';
  const sign = isRtl ? -1 : 1;
  let delta = sign * e.deltaY;
  const maxScroll = Math.max(0, container.scrollWidth - container.clientWidth);

  if (maxScroll > 0) {
    const min = isRtl ? -maxScroll : 0;
    const max = isRtl ? 0 : maxScroll;
    const target = Math.max(min, Math.min(max, container.scrollLeft + delta));
    delta = target - container.scrollLeft;
    if (delta === 0) return;
  }

  if (typeof container.scrollBy === 'function') {
    container.scrollBy({ left: delta, behavior: 'auto' });
  } else {
    container.scrollLeft += delta;
  }
}

function selectUser(user: User) {
  selectedUser.value = user;
  errorStore.clear();
  router.push({ path: '/auth', query: { user: user.id } });
}

function isStale(sequence: number) {
  return sequence !== loginSequence;
}

async function handleLogin() {
  if (isThrottled.value) {
    // The label already renders the ticking countdown for this status.
    return;
  }

  if (!selectedUser.value || !masterPassword.value) {
    errorStore.set(apiError('validation.login_required'));
    return;
  }

  const sequence = loginSequence;
  const userId = selectedUser.value.id;

  isLoading.value = true;
  errorStore.clear();

  const showFailure = async () => {
    // A route change while the verifier was running already cleared the
    // screen; do not repopulate it with a result for the previous profile.
    if (isStale(sequence)) return;

    await refreshThrottle();
    if (isStale(sequence)) return;

    if (isThrottled.value) {
      // While locked, the derived countdown renders instead of the failure.
      errorStore.clear();
    } else {
      const current = errorStore.current.value;
      if (!current || current.code === 'internal.unexpected') {
        errorStore.set(apiError('auth.no_vaults'));
      }
    }
    isLoading.value = false;
  };

  try {
    const vaults = await login(userId, masterPassword.value);
    if (isStale(sequence)) {
      // The profile was abandoned while the verifier ran. A success has
      // already unlocked the core; tear it down instead of leaving an active
      // session behind the picker. A stale failure must not leak into the
      // global error banner for the screen the user moved to.
      if (vaults) {
        await logout();
      } else {
        errorStore.clear();
      }
      return;
    }

    if (vaults && vaults.length > 0) {
      applyThrottle(null);
      router.push('/all-items');
    } else {
      await showFailure();
    }
  } catch {
    await showFailure();
  }
}

watch(() => route.query.user, applyRouteUser, { immediate: true });
</script>

<template>
  <ErrorBanner placement="auth" />

  <!-- Login Form (User Selected) -->
  <form v-if="hasUser" @submit.prevent="handleLogin" class="login-form">
    <div class="user-profile">
      <div class="user-button">
        <img
          v-if="safeIconUrl(selectedUser?.icon)"
          :src="safeIconUrl(selectedUser?.icon) ?? undefined"
          :alt="t(navMessages.userIconAlt)"
          class="icon-image"
        />
        <span v-else class="icon-text">{{ userInitial(selectedUser?.name) }}</span>
      </div>
      <span dir="auto">{{ selectedUser?.name }}</span>
    </div>

    <Input
      v-model="masterPassword"
      type="password"
      dir="ltr"
      :placeholder="t(authMessages.masterPasswordPlaceholder)"
      name="master_password"
      :maxlength="MAX_MASTER_PASSWORD_LENGTH"
      autofocus
    />

    <Button
      type="submit"
      variant="solid"
      :icon-component="LockOpen"
      :disabled="isLoading || !masterPassword || isThrottled"
      fill
    >
      <span v-if="isLoading">{{ t(commonMessages.loading) }}</span>
      <span v-else-if="isThrottled">
        {{ t(authMessages.tryAgainIn, { duration: isolate(countdownLabel) }) }}
      </span>
      <span v-else>{{ t(authMessages.unlock) }}</span>
    </Button>
  </form>

  <!-- User Selection List -->
  <div
    v-else
    ref="scrollContainer"
    class="user-list-wrapper no-scrollbar"
  >
    <ul class="user-list no-scrollbar">
      <li v-for="user in availableUsers" :key="user.id">
        <div class="user-profile">
          <button class="user-button" @click="selectUser(user)" :aria-label="user.name">
            <img
              v-if="safeIconUrl(user?.icon)"
              :src="safeIconUrl(user?.icon) ?? undefined"
              :alt="t(navMessages.userIconAlt)"
              class="icon-image"
            />
            <span v-else class="icon-text">{{ userInitial(user.name) }}</span>
          </button>
          <span dir="auto">{{ user.name }}</span>
        </div>
      </li>

      <li>
        <div class="user-profile">
          <button
            @click="router.push('/auth/new')"
            class="user-button new-user-button"
            :aria-label="t(authMessages.newUser)"
          >
            <Plus :size="40" />
          </button>
          <span>{{ t(authMessages.newUser) }}</span>
        </div>
      </li>
    </ul>
  </div>

  <p v-if="preSubmitThrottleMessage" class="error-text">{{ preSubmitThrottleMessage }}</p>
</template>

<style scoped>
.user-list-wrapper {
  display: flex;
  align-items: center;
  width: 100%;
  max-width: 40rem;
  overflow-x: auto;
  overflow-y: hidden;
  padding: 1.5rem 4rem;
  scroll-snap-type: x proximity;
  scroll-behavior: smooth;
  mask-image: linear-gradient(to right, transparent 0%, black 8%, black 92%, transparent 100%);

  -webkit-mask-image: linear-gradient(
    to right,
    transparent 0%,
    black 8%,
    black 92%,
    transparent 100%
  );
}

/* Physical-only layer: gradient direction reverses in RTL. */
[dir='rtl'] .user-list-wrapper {
  mask-image: linear-gradient(to left, transparent 0%, black 8%, black 92%, transparent 100%);

  -webkit-mask-image: linear-gradient(
    to left,
    transparent 0%,
    black 8%,
    black 92%,
    transparent 100%
  );
}

.user-list {
  display: flex;
  list-style: none;
  align-items: center;
  gap: 1.5rem;
  padding: 0 1rem;
  width: max-content;
  margin-block: 0;
  margin-inline: auto;
}

.user-profile {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.75rem;
  font-weight: 300;
  font-family: var(--font-geo);
  color: var(--color-bg);
  scroll-snap-align: center;
}

.user-button {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 6rem;
  height: 6rem;
  aspect-ratio: 1/1;

  font-size: 2.5rem;
  font-family: var(--font-geo);
  font-weight: 500;
  background-color: var(--color-accent-hover);
  color: var(--color-accent);

  cursor: pointer;
  border: none;
  transition: all 0.2s ease;
  overflow: hidden;
  border-radius: 0.375rem;
}

.user-button .icon-image {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.user-button:hover:not(:disabled) {
  opacity: 0.8;
}

.user-button:active:not(:disabled) {
  opacity: 0.5;
}

.user-button:focus-visible {
  outline: none;
  box-shadow: inset 0 0 0 2px var(--color-accent);
}

.new-user-button {
  background-color: transparent;
  color: var(--color-bg);
  border: 2px dashed var(--color-bg);
}

.new-user-button:focus-visible {
  outline: none;
  box-shadow: inset 0 0 0 2px var(--color-bg);
}

@supports (corner-shape: squircle) {
  .user-button {
    corner-shape: squircle;
    border-radius: 1.5rem;
  }
}
</style>
