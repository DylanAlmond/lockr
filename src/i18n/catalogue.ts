import enGB from './locales/en-GB.json';
import {
  DEFAULT_LOCALE,
  LOCALES,
  PSEUDO_LOCALE_TAG,
  getSelectableLocaleEntry,
  type LocaleEntry
} from './locales';

export type MessageCatalogue = Record<string, string>;

type CatalogueLoader = () => Promise<MessageCatalogue>;

// Keep the pseudo-locale out of production builds: the general loader
// explicitly excludes en-XA, while the dev-only map is dead-code eliminated
// when `import.meta.env.DEV` is false.
const catalogueModules = import.meta.glob<MessageCatalogue>(
  [
    './locales/*.json',
    '!./locales/en-GB.json',
    '!./locales/en-XA.json'
  ],
  { import: 'default' }
) as Record<string, CatalogueLoader>;

const devPseudoModules: Record<string, CatalogueLoader> = import.meta.env.DEV
  ? (import.meta.glob<MessageCatalogue>('./locales/en-XA.json', {
      import: 'default'
    }) as Record<string, CatalogueLoader>)
  : {};

const rawCache = new Map<string, MessageCatalogue>();
const mergedCache = new Map<string, MessageCatalogue>();

rawCache.set(DEFAULT_LOCALE, enGB as MessageCatalogue);
mergedCache.set(DEFAULT_LOCALE, enGB as MessageCatalogue);

/** Merge in contract order: source English, base language, exact tag. */
export function mergeCatalogues(
  english: MessageCatalogue,
  base?: MessageCatalogue | null,
  exact?: MessageCatalogue | null
): MessageCatalogue {
  return { ...english, ...(base ?? {}), ...(exact ?? {}) };
}

function baseLanguageOf(tag: string): string {
  return tag.split('-')[0] ?? tag;
}

function loaderFor(
  tag: string,
  entries: readonly LocaleEntry[] = LOCALES
): CatalogueLoader | undefined {
  // Validate at the loader boundary too: a draft or unknown registry entry is
  // never loaded, even if a catalogue JSON file exists on disk.
  if (!getSelectableLocaleEntry(tag, entries)) return undefined;
  if (tag === PSEUDO_LOCALE_TAG) {
    return (
      devPseudoModules[`./locales/${tag}.json`] ??
      devPseudoModules['./locales/en-XA.json']
    );
  }
  return catalogueModules[`./locales/${tag}.json`];
}

async function loadRawCatalogue(
  tag: string,
  entries: readonly LocaleEntry[] = LOCALES
): Promise<MessageCatalogue> {
  if (tag === DEFAULT_LOCALE) return enGB as MessageCatalogue;

  const cached = rawCache.get(tag);
  if (cached) return cached;

  const loader = loaderFor(tag, entries);
  if (!loader) {
    // A missing optional catalogue falls back to English rather than failing.
    rawCache.set(tag, {});
    return {};
  }

  try {
    const loaded = await loader();
    const catalogue =
      loaded && typeof loaded === 'object' ? (loaded as MessageCatalogue) : {};
    rawCache.set(tag, catalogue);
    return catalogue;
  } catch {
    rawCache.set(tag, {});
    return {};
  }
}

/**
 * Loads (once) and merges the catalogue for a registry tag. `en-GB` is static;
 * other catalogues are lazy dynamic imports cached per tag. Missing catalogues
 * resolve to English so a missing file never breaks startup or switching.
 */
export async function loadLocaleCatalogue(
  tag: string,
  entries: readonly LocaleEntry[] = LOCALES
): Promise<MessageCatalogue> {
  // Draft and unknown tags resolve to English and are never cached under the
  // rejected tag, so a later promotion/registry change still loads normally.
  if (!getSelectableLocaleEntry(tag, entries)) {
    return enGB as MessageCatalogue;
  }

  const cached = mergedCache.get(tag);
  if (cached) return cached;

  const base = baseLanguageOf(tag);
  const [baseMessages, exactMessages] = await Promise.all([
    base !== tag ? loadRawCatalogue(base, entries) : Promise.resolve<MessageCatalogue>({}),
    loadRawCatalogue(tag, entries)
  ]);

  const merged = mergeCatalogues(
    enGB as MessageCatalogue,
    baseMessages,
    exactMessages
  );
  mergedCache.set(tag, merged);
  return merged;
}

/** Returns the merged catalogue if loaded, otherwise the English source. */
export function getLoadedCatalogue(tag: string): MessageCatalogue {
  return mergedCache.get(tag) ?? (enGB as MessageCatalogue);
}
