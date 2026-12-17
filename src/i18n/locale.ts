import { computed, ref, type ComputedRef, type Ref } from 'vue';
import { loadLocaleCatalogue } from './catalogue';
import {
  DEFAULT_LOCALE,
  LOCALES,
  getSelectableLocaleEntry,
  selectableLocales,
  type LocaleEntry
} from './locales';

export const LOCALE_STORAGE_KEY = 'lockr.locale';

function storage(): Storage | null {
  try {
    if (typeof globalThis === 'undefined' || !('localStorage' in globalThis)) {
      return null;
    }
    return globalThis.localStorage;
  } catch {
    return null;
  }
}

/** Normalise `_` to `-` and canonicalise a BCP-47 tag, or null if invalid. */
function canonicaliseLocale(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  try {
    const canonical = Intl.getCanonicalLocales(trimmed.replace(/_/g, '-'));
    return canonical.length === 1 ? (canonical[0] ?? null) : null;
  } catch {
    return null;
  }
}

function localeOfTag(tag: string): Intl.Locale | null {
  try {
    return new Intl.Locale(tag);
  } catch {
    return null;
  }
}

/**
 * Match one canonicalised preference against the registry:
 * exact tag -> language+script -> base language -> en-* -> none.
 */
export function matchRegistryLocale(
  preference: string,
  entries: readonly LocaleEntry[] = LOCALES
): string | null {
  const canonical = canonicaliseLocale(preference);
  if (!canonical) return null;

  // Draft locales are never candidates for detection, even by exact tag or
  // base-language fallback.
  const selectable = selectableLocales(entries);

  const lower = canonical.toLowerCase();
  const exact = selectable.find((entry) => entry.tag.toLowerCase() === lower);
  if (exact) return exact.tag;

  const parsed = localeOfTag(canonical);
  if (!parsed) return null;

  if (parsed.script) {
    for (const entry of selectable) {
      const candidate = localeOfTag(entry.tag);
      if (
        candidate?.script &&
        candidate.script.toLowerCase() === parsed.script.toLowerCase() &&
        candidate.language.toLowerCase() === parsed.language.toLowerCase()
      ) {
        return entry.tag;
      }
    }
  }

  const baseMatch = selectable.find((entry) => {
    const candidate = localeOfTag(entry.tag);
    return candidate?.language.toLowerCase() === parsed.language.toLowerCase();
  });
  if (baseMatch) return baseMatch.tag;

  if (parsed.language.toLowerCase() === 'en') {
    const english = selectable.find((entry) => entry.tag.toLowerCase() === 'en-gb');
    if (english) return english.tag;
  }

  return null;
}

function browserPreferences(): string[] {
  const preferences: string[] = [];
  try {
    if (typeof navigator === 'undefined') return preferences;
    if (Array.isArray(navigator.languages)) {
      for (const language of navigator.languages) {
        if (typeof language === 'string') preferences.push(language);
      }
    }
    if (typeof navigator.language === 'string' && navigator.language) {
      preferences.push(navigator.language);
    }
  } catch {
    // Treat unavailable navigator data as no preference.
  }
  return preferences;
}

/**
 * Detect the active registry tag from navigator preferences. Each preference
 * is tried in order; the first supported one wins, otherwise en-GB.
 */
export function detectLocale(
  preferences?: readonly string[],
  entries: readonly LocaleEntry[] = LOCALES
): string {
  const candidates =
    preferences !== undefined ? preferences : browserPreferences();
  for (const preference of candidates) {
    if (typeof preference !== 'string') continue;
    const matched = matchRegistryLocale(preference, entries);
    if (matched) return matched;
  }
  return getSelectableLocaleEntry(DEFAULT_LOCALE, entries)?.tag ?? DEFAULT_LOCALE;
}

export function readStoredLocale(entries: readonly LocaleEntry[] = LOCALES): string | null {
  const store = storage();
  if (!store) return null;

  let raw: string | null;
  try {
    raw = store.getItem(LOCALE_STORAGE_KEY);
  } catch {
    return null;
  }
  if (raw === null) return null;

  const canonical = canonicaliseLocale(raw);
  const entry = canonical ? getSelectableLocaleEntry(canonical, entries) : undefined;
  if (!canonical || !entry || entry.tag !== canonical) {
    try {
      store.removeItem(LOCALE_STORAGE_KEY);
    } catch {
      // Storage failure degrades to detection.
    }
    return null;
  }
  return entry.tag;
}

export function writeStoredLocale(
  tag: string,
  entries: readonly LocaleEntry[] = LOCALES
): void {
  const canonical = canonicaliseLocale(tag);
  const entry = canonical ? getSelectableLocaleEntry(canonical, entries) : undefined;
  if (!canonical || !entry || entry.tag !== canonical) return;

  const store = storage();
  if (!store) return;
  try {
    store.setItem(LOCALE_STORAGE_KEY, entry.tag);
  } catch {
    // Storage failure degrades to detection-only for this session.
  }
}

export function clearStoredLocale(): void {
  const store = storage();
  if (!store) return;
  try {
    store.removeItem(LOCALE_STORAGE_KEY);
  } catch {
    // Ignore storage failures.
  }
}

/**
 * Apply one registry entry's tag and direction to the document root. Exported
 * so the root direction ownership can be exercised with RTL entries before a
 * beta catalogue is registered.
 */
export function applyDocumentLocale(entry: LocaleEntry): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  if (!root) return;
  root.lang = entry.tag;
  root.dir = entry.dir;
}

function initialLocale(): string {
  return readStoredLocale() ?? detectLocale();
}

/** The single active registry tag driving messages, Intl, lang and dir. */
export const locale: Ref<string> = ref(initialLocale());

/** Reactive text direction derived from the same registry entry. */
export const dir: ComputedRef<'ltr' | 'rtl'> = computed(
  () => getSelectableLocaleEntry(locale.value)?.dir ?? 'ltr'
);

// Apply lang/dir as early as the module is loaded; initLocale() repeats this
// before mount once the active catalogue is ready.
const earlyEntry =
  getSelectableLocaleEntry(locale.value) ??
  getSelectableLocaleEntry(DEFAULT_LOCALE);
if (earlyEntry) applyDocumentLocale(earlyEntry);

/** Incremented whenever a lazy catalogue finishes loading. */
export const catalogueRevision = ref(0);

let switchSequence = 0;

/**
 * Boot helper: sets root lang/dir before mount and awaits the initial lazy
 * catalogue (if any) so the first render uses the right messages.
 */
export async function initLocale(): Promise<void> {
  const entry =
    getSelectableLocaleEntry(locale.value) ??
    getSelectableLocaleEntry(DEFAULT_LOCALE);
  if (!entry) return;
  locale.value = entry.tag;
  applyDocumentLocale(entry);
  await loadLocaleCatalogue(entry.tag);
  catalogueRevision.value += 1;
}

/**
 * Validate against the registry, persist the explicit choice, load its
 * catalogue, and update the reactive locale plus root lang/dir live.
 */
export async function setLocale(
  tag: string,
  entries: readonly LocaleEntry[] = LOCALES
): Promise<void> {
  const canonical = canonicaliseLocale(tag);
  const entry = canonical ? getSelectableLocaleEntry(canonical, entries) : undefined;
  if (!canonical || !entry || entry.tag !== canonical) {
    throw new Error(`Unsupported locale: ${tag}`);
  }

  const sequence = ++switchSequence;
  writeStoredLocale(entry.tag, entries);
  await loadLocaleCatalogue(entry.tag, entries);
  if (sequence !== switchSequence) return;

  locale.value = entry.tag;
  catalogueRevision.value += 1;
  applyDocumentLocale(entry);
}

/** Autonym via Intl.DisplayNames, with the tag itself as fallback. */
export function localeDisplayName(tag: string): string {
  try {
    const display = new Intl.DisplayNames([tag], { type: 'language' }).of(tag);
    return display || tag;
  } catch {
    return tag;
  }
}
