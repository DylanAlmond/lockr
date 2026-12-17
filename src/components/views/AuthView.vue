<script setup lang="ts">
import Logo from '../../assets/logo.svg';
import Shield from '../../assets/logo-shield.svg';
import Titlebar from '../layout/Titlebar.vue';
import { ArrowLeft } from '@lucide/vue';
import { useRouter } from 'vue-router';
import Button from '../ui/Button.vue';
import LocaleSwitcher from '../ui/LocaleSwitcher.vue';
import { authMessages, navMessages, t } from '../../i18n';

const router = useRouter();
</script>

<template>
  <div class="wrapper">
    <Titlebar class="titlebar">
      <Button
        v-if="router.currentRoute.value.fullPath !== '/auth'"
        class="back-button"
        name="navigate-back"
        :aria-label="t(navMessages.back)"
        variant="label"
        :icon-component="ArrowLeft"
        :icon-props="{ class: 'dir-icon' }"
        icon-only
        @click="router.replace('/auth')"
      />
      <LocaleSwitcher
        compact
        class="auth-language"
        :title="t(authMessages.languageSwitch)"
      />
    </Titlebar>

    <div class="login-container">
      <div class="login-content">
        <Logo class="logo" />
        <router-view />
      </div>
    </div>

    <Shield class="shield" />
  </div>
</template>

<style scoped>
.back-button {
  --button-icon-color: var(--color-bg);
  margin-inline-end: auto;
}

.auth-language {
  margin-inline-end: 0.5rem;
}

.wrapper {
  display: flex;
  flex-direction: column;
  height: 100%;
  width: 100%;
  background: linear-gradient(135deg, #875cff 0%, #7542ff 100%), #ffffff;
  position: relative;
  overflow: hidden;
}

.titlebar {
  border: none;
}

.titlebar:not([data-platform='macos']) :deep(.window-button) {
  color: var(--color-accent-hover) !important;
  background-color: transparent !important;
}

.shield {
  position: absolute;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);
  width: 240%;
  height: auto;
  opacity: 0.025;
  pointer-events: none;
  z-index: 0;
}

.shield :deep(*) {
  fill: white;
}

.login-container {
  position: relative;
  z-index: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: flex-start;
  box-sizing: border-box;
  flex: 1 1 auto;
  min-height: 0;
  width: 100%;
  padding: 1rem 1rem 3rem;
  overflow-x: hidden;
  overflow-y: auto;
}

/* Auto block margins centre the group when it fits and collapse to zero when
   it does not, so a short window scrolls from the top instead of clipping. */
.login-content {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 1rem;
  width: 100%;
  min-width: 0;
  margin-block: auto;
  padding-block: 1rem;
}

.logo {
  height: 7.5rem;
  width: auto;
}

.logo :deep(*) {
  fill: white !important;
}

/* Shared styles for child views (Login & Register) */
.login-container :deep(.login-form) {
  display: flex;
  flex-direction: column;
  width: 100%;
  max-width: 22.5rem;
  gap: 1rem;
}

.login-container :deep(.login-form .input) {
  background-color: var(--color-bg);
}

.login-container :deep(.login-form button) {
  --button-icon-color: var(--color-accent);
  color: var(--color-accent);
}

.login-container :deep(.login-form .input),
.login-container :deep(.login-form button) {
  transition: all 0.2s ease;
}

.login-container :deep(.login-form .input:focus-within),
.login-container :deep(.login-form button:focus-visible) {
  box-shadow: inset 0 0 0 2px var(--color-accent-muted);
}

.login-container :deep(.error-text) {
  color: #ffcccc;
  font-size: 0.875rem;
  text-align: center;
  margin-top: 0.5rem;
  width: 100%;
  max-width: 22.5rem;
}
</style>
