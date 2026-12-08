import { onUnmounted, watch } from 'vue';
import { useRoute } from 'vue-router';

/**
 * R-S3: run `clear` when the route changes or the component unmounts, so a
 * secret draft cannot outlive its form. Call it before any item-change watcher
 * that refetches, so a route+item change clears first and then fetches once.
 *
 * The item-change watcher stays with the caller because it also reloads the
 * form for the new item.
 */
export function useDraftTeardown(clear: () => void) {
  const route = useRoute();
  watch(
    () => route.fullPath,
    () => clear()
  );
  onUnmounted(clear);
}
