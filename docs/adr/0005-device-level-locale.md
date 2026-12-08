# ADR-0005: Device-level locale with live switching

- **Status:** Proposed
- **Date:** 2026-12-06
- **Deciders:** DylanAlmond

## Context

Lockr supports multiple user profiles on one device and shows an auth screen before any profile is active. A language setting therefore has to answer four questions: where it is stored, what happens before login, whether it follows the OS, and whether it can change without restarting.

Storing it in the user profile would leave the auth screen without a choice and make the shared device switch languages per profile. Bundling a Tauri store plugin or a Rust settings file adds machinery for one non-secret tag.

## Decision

- The language is a **device-level** setting stored in `localStorage` under `lockr.locale`.
- Only an **explicit** choice is persisted. If the key is absent, the app detects on every launch from `navigator.languages`, then `navigator.language`, then `en-GB`. A stored value must match the registry exactly or it is removed.
- One mapped registry tag drives messages, `Intl` formatting, `dir` and `lang`. Regional tags fall back to the base catalog (`de-AT -> de`); there is no dual-locale formatting.
- Switching is live: `setLocale` validates, persists, loads the catalogue, updates the computed `IntlShape`, and sets `document.documentElement.lang`/`dir`. No restart.
- `en-GB` is the source; fallback is `xx-YY -> xx -> en-GB` implemented by merging catalogues, because FormatJS has no cross-catalogue fallback.
- The switcher appears in Settings and on the auth screen, labelled with autonyms and no flags; beta locales carry a Beta label.
- Display names come from `Intl.DisplayNames`; no bundled locale metadata.

## Consequences

- The auth screen can be localised before any profile exists.
- All profiles share one language, which is predictable on a shared device.
- An unpinned user follows OS changes on the next launch; a pinned user does not.
- Regional formatting is approximated by the base language (`de-AT` gets `de` dates). Adding regional catalogues can refine this later.
- No Tauri plugin or Rust settings file is needed; a locale tag is not secret.
- A future per-user override can layer on top without changing the single-active-locale contract.

## Alternatives considered

- **Store in the user profile**: breaks pre-login localisation and forces per-profile switching.
- **Tauri store plugin**: a JSON file and capability for one string.
- **Rust-managed settings**: atomic writes and tests, but new backend surface for non-secret UI state.
- **Two locales (requested for formatting, matched for messages)**: better regional fidelity, but a hidden second state where UI language and date conventions disagree.
