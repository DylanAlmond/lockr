<script setup lang="ts">
import { RouterView } from 'vue-router';
import BaseModal from './components/ui/BaseModal.vue';
import ErrorBanner from './components/ui/ErrorBanner.vue';
import { useSessionTimeout } from './composables/useSessionTimeout';

// App-lifetime: idle lock, absolute cap and the expiry handler for any command.
useSessionTimeout();
</script>

<template>
  <RouterView />
  <BaseModal />
  <ErrorBanner />
</template>
