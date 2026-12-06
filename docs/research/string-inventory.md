# String inventory — renderer copy and UI-reaching backend text

**Commit:** `9ba652d` (`main`)
**Purpose:** size the i18n migration, define the catalogue's real surface, and separate translatable copy from storage identifiers before the catalogue architecture is designed.

## Method

- Scanned every SFC under `src/components/**` and every module under `src/**/*.ts`.
- Template text and attributes were extracted mechanically with line numbers; script-side copy (menus, modal configuration, error constants) was read and catalogued manually; backend messages were read from `src-tauri/src/{error,commands,user_manager,crypto,vault_manager}.rs`.
- Excluded: CSS, comments, `console.*`/`eprintln!` diagnostics, test strings, and `src/seed.ts` demo content (see "Fixture data").
- The generated appendix lists every template occurrence; the prose sections add the script-side and backend-origin strings that a template scan cannot see.

## At a glance

| Measure | Count |
| --- | ---: |
| SFCs containing user-facing strings | 30 |
| Unique template strings | 258 |
| Template occurrences (attributes + text) | 266 |
| — copy | 79 |
| — field labels | 57 |
| — placeholders | 52 |
| — accessibility text (`aria-label`, `alt`) | 47 |
| — empty / state messages | 13 |
| — dynamic / interpolated | 16 |
| — tooltips | 2 |
| Script-side strings (menus, modals, errors, constants) | ~50 |
| Backend error variants | 10 |
| Backend validation messages | 6 distinct |
| Backend internal messages that reach IPC | 5 |
| Generated names (default vault) | 1 |

Template occurrences by surface:

| Surface | Components | Occurrences |
| --- | ---: | ---: |
| Layout | 2 (`AppLayout`, `Sidebar`; `Titlebar` has none) | 15 |
| Panel | 9 | 122 |
| UI | 17 | 100 |
| Views | 4 | 29 |

The migration surface is **30 components**, not the ~50 files in `src/components`. `Titlebar`, `Button`, `Dropdown`, `AppShell`, `BaseModal`, `App.vue`, the router, stores and composables carry no copy of their own.

## What this changes about the plan

1. **No message in the current UI needs `plural` or `select`.** Every dynamic case is simple interpolation (listed below). ICU remains the chosen syntax, but plural-category QA (the gap the FormatJS research found) will be untested until a count-bearing message exists. If Arabic plural verification matters at launch, add at least one deliberately pluralised string (for example an item count) rather than testing on a message that never exercises the categories.
2. **Field labels do double duty.** They render as headings and are interpolated into accessibility copy: `` `Copy ${label}` `` (`ItemField.vue:137`) and `` `Toggle ${label} visibility` `` (`CardDetails.vue`). Translating the label independently can break the composed sentence (case, gender, word order). The catalogue needs separate keys for the label and the surrounding action message, with the label passed as an ICU argument — not string concatenation.
3. **Password strength is array-index coupled.** `PASSWORDSTRENGTHS[entropy.score]` (`AccountEdit.vue:274`, `NewAccountForm.vue:166`, `AccountDetails.vue:246`) means the catalogue must keep five ordered entries or move to semantic keys (`strength.veryWeak` … `strength.excellent`). Resolved by the catalogue ticket.
4. **Colour names are accessibility-only.** The eight names in `VAULT_COLORS` are used solely as `aria-label` on swatches (`ColorPicker.vue:44`); the visible picker uses `label = 'color'`. Both still need translation.
5. **Month names and ordinals must not become catalogue entries.** `ItemList.vue:69–82` hardcodes English month names, and `timestamp.ts` builds English ordinals and rewrites `pm`/`am`. Both move to `Intl.DateTimeFormat` in the locale-formatting ticket.
6. **Accessibility strings are the largest structured group (47).** They include ternaries that must become two keys each: hide/show details (`AppLayout.vue:138`), show/hide password (`Input.vue`), sort direction (`ItemList.vue`), and Copy/Toggle composites.
7. **Three icon-only window controls have no accessible name at all** (`Titlebar.vue:39–46`: minimize, maximize/restore, close). This is a pre-existing a11y gap, not just a translation gap; it should be fixed while the controls are touched for RTL.
8. **The backend still sends prose.** `LoginView`, `RegisterView`, and every `useVault`/`useUser` catch block either display `String(e)` or a hardcoded fallback. All of it must become the coded error contract; the inventory below is the complete set of strings that currently crosses the boundary.
9. **Source strings are inconsistent for the same concept.** `label="name"` (Settings, vault) versus `label="display name"` (account) versus `label="full name"` (identity), and `No Value` is used both as a placeholder and as a display fallback. The translation glossary (workflow ticket) should settle canonical terms before keys are minted.
10. **No casing transforms are used.** Copy mixes sentence case (labels), Title Case (buttons), and all-caps only through CSS-free text; translation must carry its own casing per locale, and keys should not assume English capitalisation.
11. **`Cancel` appears 12 times, `No Value` 9, `tags` 8, `Save` 4, `Create` 4, `Edit`/`Editing` 4 each.** The catalogue should use shared `common.*` keys for these rather than per-component duplicates.

## Interpolated and dynamic strings

These are the only strings that need ICU arguments today. None needs a plural category.

| Location | Current shape | Suggested ICU shape |
| --- | --- | --- |
| `Sidebar.vue:93` | `Delete "${vault.name}"` | `Delete “{name}”` |
| `AccountDetails.vue:110` | `Delete "{display_name}"` / `Delete Account` | `Delete “{name}”` / `kind.account.deleteTitle` |
| `CardDetails.vue:152` | `Delete "{label}"` / `Delete Card` | same pattern |
| `IdentityDetails.vue:87` | `Delete "{label}"` / `Delete Identity` | same pattern |
| `NoteDetails.vue:86` | `Delete "{label}"` / `Delete Note` | same pattern |
| `MoveItemModal.vue:84–88` | `Choose a vault to move "{item}" to.` / `this item` | `{hasItem, select, true {…{item}…} other {…this item…}}` |
| `CardDetails.vue` | `` `Toggle ${field.label} visibility` `` | `Toggle {field} visibility` |
| `ItemField.vue:137` | `` `Copy ${label}` `` | `Copy {field}` |
| `AlertModal.vue:36–38` | `Type <strong>{value}</strong> to confirm` | markup-preserving message; the bold run is a design decision |
| `ItemList.vue:61` | `ending in ${last4}` | `ending in {last4}` |
| `AboutAppModal.vue:24` | `Version Beta {version}` | `Version Beta {version}` (brand/version arguments untranslated) |
| `AboutAppModal.vue:33` | `© {year} Dylan Almond` | `© {year} Dylan Almond` (proper noun fixed) |
| `Sidebar.vue:132–134` | `No User` fallback | `common.noUser` |

## Script-side and configuration copy

| File:line | String | Kind |
| --- | --- | --- |
| `src/components/layout/AppLayout.vue:52` | `New Vault` | menu item |
| `src/components/layout/AppLayout.vue:63` | `New Item` | menu item |
| `src/components/layout/Sidebar.vue:27` | `All Items` | nav |
| `src/components/layout/Sidebar.vue:28` | `Favourites` | nav |
| `src/components/layout/Sidebar.vue:29` | `Recently Accessed` | nav |
| `src/components/layout/Sidebar.vue:34` | `Logout` | menu / a11y |
| `src/components/layout/Sidebar.vue:38` | `Settings` | menu |
| `src/components/layout/Sidebar.vue:42` | `About` | menu |
| `src/components/layout/Sidebar.vue:80` | `Edit Vault` | menu |
| `src/components/layout/Sidebar.vue:90` | `Delete Vault` | menu |
| `src/components/layout/Sidebar.vue:95` | `Are you sure… All items in this vault will be deleted. This can't be undone.` | modal body |
| `src/components/layout/Sidebar.vue:96` | `Delete` | modal action |
| `src/components/layout/Sidebar.vue:132,134` | `No User` | fallback |
| `src/components/panel/AccountDetails.vue:95` | `Move to Vault` | menu |
| `src/components/panel/AccountDetails.vue:106` | `Delete Account` | menu |
| `src/components/panel/AccountDetails.vue:112` | `Are you sure… This can't be undone.` | modal body |
| `src/components/panel/AccountDetails.vue:113` | `Delete` | modal action |
| `src/components/panel/CardDetails.vue:138` | `Move to Vault` | menu |
| `src/components/panel/CardDetails.vue:149` | `Delete Card` | menu |
| `src/components/panel/CardDetails.vue:157` | `Are you sure… This can't be undone.` | modal body |
| `src/components/panel/CardDetails.vue:158` | `Delete` | modal action |
| `src/components/panel/IdentityDetails.vue:73` | `Move to Vault` | menu |
| `src/components/panel/IdentityDetails.vue:84` | `Delete Identity` | menu |
| `src/components/panel/IdentityDetails.vue:92` | `Are you sure… This can't be undone.` | modal body |
| `src/components/panel/IdentityDetails.vue:93` | `Delete` | modal action |
| `src/components/panel/NoteDetails.vue:72` | `Move to Vault` | menu |
| `src/components/panel/NoteDetails.vue:83` | `Delete Note` | menu |
| `src/components/panel/NoteDetails.vue:91` | `Are you sure… This can't be undone.` | modal body |
| `src/components/panel/NoteDetails.vue:92` | `Delete` | modal action |
| `src/components/panel/ItemList.vue:61` | `ending in {last4}` | dynamic copy |
| `src/components/panel/ItemList.vue:69–82` | `January` … `December` | locale data (replace with `Intl`) |
| `src/components/panel/ItemList.vue:85` | `Date Updated` | sort category |
| `src/components/panel/ItemList.vue:86` | `Alphabetical` | sort category |
| `src/components/ui/NewItemModal.vue:36–39` | `Account`, `Card`, `Note`, `Identity` | kind names |
| `src/components/ui/NewItemModal.vue:36–39` | `Logins, emails, passwords`; `Bank Cards, Credit Cards`; `Plain note with a body`; `Names, addresses, contacts` | kind descriptions |
| `src/components/views/SettingsView.vue:47` | `Delete Account` | modal title |
| `src/components/views/SettingsView.vue:48–49` | `Are you sure… This will permanently delete your account profile from this device. This can't be undone.` | modal body |
| `src/components/views/SettingsView.vue:50` | `Delete` | modal action |
| `src/components/views/LoginView.vue:50` | `Please select a user and enter a master password.` | validation |
| `src/components/views/LoginView.vue:62` | `Failed to unlock vaults. Is the password correct?` | error fallback |
| `src/components/views/RegisterView.vue:19` | `Please enter a name and a master password.` | validation |
| `src/components/views/RegisterView.vue:31` | `Failed to create a new user.` | error fallback |
| `src/components/ui/VaultModal.vue:70` | `Edit Vault` / `New Vault` | modal title |
| `src/components/ui/VaultModal.vue:93` | `Saving…`, `Creating…`, `Save`, `Create` | button states |
| `src/components/ui/MoveItemModal.vue:86` | `this item` | fallback |
| `src/components/ui/AlertModal.vue:37–38` | `Type` … `to confirm` | modal body |
| `src/components/ui/AlertModal.vue:52` | `Confirm` | fallback action |
| `src/components/ui/ItemField.vue:126–127` | `Copied!`, `No Value` | feedback / fallback |
| `src/components/ui/Select.vue:37` | `Select an option` | default placeholder |
| `src/components/ui/ColorPicker.vue:19` | `color` | default label |
| `src/components/ui/AboutAppModal.vue:24` | `Version Beta {version}` | copy |
| `src/components/ui/AboutAppModal.vue:29–30` | `A desktop application built with Tauri, Vue, and TypeScript.` | copy |
| `src/components/ui/AboutAppModal.vue:33` | `© {year} Dylan Almond` | copy |
| `src/util/constants.ts:1` | `Very Weak`, `Weak`, `Fair`, `Good`, `Excellent` | strength labels |
| `src/util/constants.ts:4–11` | `Violet`, `Blue`, `Green`, `Amber`, `Red`, `Pink`, `Cyan`, `Slate` | colour names (a11y) |
| `src/util/timestamp.ts:1–36` | `1st/2nd/3rd/…`, `en-GB`, `p.m.`/`a.m.` | locale formatting |
| `src/util/imageUpload.ts:9,28,54,61,81,107,128,158,165` | `File must be an image`, `Failed to get canvas context`, `Failed to load image`, `Failed to read file`, `Failed to get source canvas context` | user-facing errors |

## Backend-origin strings that reach the UI

Today these arrive as `String(e)` and are rendered directly. Each becomes a code (error-contract ticket); the right-hand column is an indicative family, not the final taxonomy.

| Source | Message | Indicative code |
| --- | --- | --- |
| `error.rs:5` | `Vault not found: {id}` | `vault.not_found` |
| `error.rs:8` | `Item not found: {id}` | `item.not_found` |
| `error.rs:11` | `User not found: {id}` | `user.not_found` |
| `error.rs:14` | `Wrong master password` | `auth.wrong_password` |
| `error.rs:17` | `Vault is locked` | `vault.locked` |
| `error.rs:20` | `Encryption error: {detail}` | `crypto.encryption_failed` |
| `error.rs:23` | `Decryption Error: {detail}` | `crypto.decryption_failed` |
| `error.rs:26` | `IO error: {detail}` | `io.failure` (detail logged, never shown) |
| `error.rs:29` | `Serialization error: {detail}` | `storage.serialization_failed` |
| `error.rs:32` | `Validation Error: {detail}` | `validation.*` |
| `vault_manager.rs:414` | `Card expiry month must be between 1 and 12, got {month}` | `validation.card_expiry_range` |
| `vault_manager.rs:430,712,748` | `This kind of item has no secret fields` | `validation.no_secret_fields` |
| `vault_manager.rs:438,717,753` | `Unknown secret field '{key}' for this kind of item` | `validation.unknown_secret_field` |
| `vault_manager.rs:549` | `Changing an item's kind is not supported` | `validation.kind_immutable` |
| `vault_manager.rs:587` | `Item is already in this vault` | `validation.already_in_vault` |
| `vault_manager.rs:813` | `Item has no password` | `validation.no_password` |
| `commands.rs:82` | `No user is active` | `user.none_active` |
| `commands.rs:59` | `Personal` (default vault name) | generated name; decide whether localized |
| `user_manager.rs:112,142,154` | `User not registered` | `user.not_registered` |
| `user_manager.rs:125` | `Invalid secret key length` | internal; generic error + log |
| `user_manager.rs:139,178,200,215,226` | `No user is active` | `user.none_active` |
| `user_manager.rs:160,232,246` | `active_path is not set` | internal; generic error + log |
| `crypto.rs:123,151,193` | `Data too short` | internal; generic error + log |

The internal messages (`active_path`, `Invalid secret key length`, `Data too short`, raw `IO`/`Serialization` detail) must never render verbatim; they collapse into the generic unexpected-error message with detail written to the local log.

## Identifiers that must never be translated

- **Secret field keys:** `password`, `card_number`, `security_code`, `pin` (`models.rs:23–28`, mirrored in `src/util/secrets.ts`). Their display labels are separate strings.
- **Item kind wire tags:** `account`, `card`, `note`, `identity` (`ItemKind` serde tags).
- **Route names and paths:** `all-items`, `vault`, `settings`, `auth`, `new`; mode values `edit`/`create`.
- **Query keys and values:** `filter`, `tags`, `favourites`, `recently-accessed`.
- **Storage:** `user.json`, `<uuid>.json`, `.vault`, `.vault.OLD`, `schema_version`, `vault_ids`, `encrypted_secret_key`.
- **DOM/configuration:** CSS classes, ids, `data-*`, Tauri identifiers (`com.karkand.lockr`, product name `Lockr`), lucide icon names, `VITE_LOGO_API_TOKEN`.
- **Mask glyphs and separators:** `••••`, `•••`, card grouping, the ellipsis in truncated snippets.
- **Diagnostics:** `console.*` and `eprintln!` text, test names, panic messages.

## Fixture data

`src/seed.ts` contains 323 lines of demo accounts, cards, notes and identities (34 display names/titles). It is development fixture content, not UI copy: leave it untranslated. It will look mixed-script in RTL screenshots; use the pseudo-locale for layout QA rather than translating the fixture.

## Files with no user-facing strings

`src/App.vue`, `src/main.ts`, `src/router/index.ts`, `src/stores/appStore.ts`, `src/composables/*` (they forward `String(e)` but hold no literal copy), `src/types/index.ts`, `src/style.css`, `src/components/layout/Titlebar.vue` (three unlabeled controls — see the a11y gap above), `AppShell.vue`, `Button.vue`, `Dropdown.vue`, `BaseModal.vue`.

## Suggested key families for the catalogue ticket

Indicative only; the taxonomy is that ticket's decision.

- `common.*` — Cancel, Save, Create, Delete, Edit, Editing, Confirm, Close, No Value, No User, Copied!
- `nav.*` — All Items, Favourites, Recently Accessed, My Vaults, Add, Settings, About, Logout
- `kind.*` — account/card/note/identity names and descriptions
- `field.*` — username, email, password, card number, expiry, PIN, address, etc.
- `action.*` — Copy {field}, Toggle {field} visibility, Move to Vault, Delete {kind}
- `modal.*` — titles and confirmation bodies, including the destructive-action template
- `settings.*`, `auth.*`
- `validation.*` — frontend form checks
- `error.*` — one key per backend code
- `strength.*` — five ordered labels as semantic keys
- `color.*` — eight colour names

## Appendix A — generated template inventory

| File | Line(s) | Kind | String |
| --- | --- | --- | --- |
| src/components/layout/AppLayout.vue | 80 | a11y | `aria-label=Back` |
| src/components/layout/AppLayout.vue | 90 | a11y | `aria-label=Forward` |
| src/components/layout/AppLayout.vue | 138 | a11y | `aria-label=isPanelOpen ? 'Hide details' : 'Show details'` |
| src/components/layout/AppLayout.vue | 116 | copy | `Add` |
| src/components/layout/AppLayout.vue | 138 | dynamic | `:aria-label=isPanelOpen ? 'Hide details' : 'Show details'` |
| src/components/layout/AppLayout.vue | 106 | placeholder | `placeholder=Search...` |
| src/components/layout/Sidebar.vue | 131 | a11y | `alt=User icon` |
| src/components/layout/Sidebar.vue | 138 | a11y | `aria-label=Logout` |
| src/components/layout/Sidebar.vue | 168 | a11y | `aria-label=New Vault` |
| src/components/layout/Sidebar.vue | 207 | a11y | `aria-label=Settings` |
| src/components/layout/Sidebar.vue | 118, 192 | a11y | `aria-label=Vault Options` |
| src/components/layout/Sidebar.vue | 170 | copy | `Add` |
| src/components/layout/Sidebar.vue | 163 | copy | `My Vaults` |
| src/components/layout/Sidebar.vue | 212 | copy | `Settings` |
| src/components/panel/AccountDetails.vue | 200 | a11y | `alt=Account icon` |
| src/components/panel/AccountDetails.vue | 183 | a11y | `aria-label=Account Menu` |
| src/components/panel/AccountDetails.vue | 164 | a11y | `aria-label=Favourite` |
| src/components/panel/AccountDetails.vue | 252 | a11y | `aria-label=View Password` |
| src/components/panel/AccountDetails.vue | 176 | copy | `Edit` |
| src/components/panel/AccountDetails.vue | 264 | copy | `tags` |
| src/components/panel/AccountDetails.vue | 148 | empty/state | `No account found.` |
| src/components/panel/AccountDetails.vue | 228 | field-label | `label=email` |
| src/components/panel/AccountDetails.vue | 237 | field-label | `label=password` |
| src/components/panel/AccountDetails.vue | 219 | field-label | `label=username` |
| src/components/panel/AccountEdit.vue | 230 | a11y | `aria-label=Click to upload account icon` |
| src/components/panel/AccountEdit.vue | 220 | copy | `Cancel` |
| src/components/panel/AccountEdit.vue | 282 | copy | `Couldn't load the stored password — password changes were not saved.` |
| src/components/panel/AccountEdit.vue | 217 | copy | `Editing` |
| src/components/panel/AccountEdit.vue | 221 | copy | `Save` |
| src/components/panel/AccountEdit.vue | 287 | copy | `tags` |
| src/components/panel/AccountEdit.vue | 268 | dynamic | `:placeholder=passwordPlaceholder` |
| src/components/panel/AccountEdit.vue | 212 | empty/state | `No account found.` |
| src/components/panel/AccountEdit.vue | 235 | field-label | `label=display name` |
| src/components/panel/AccountEdit.vue | 255 | field-label | `label=email` |
| src/components/panel/AccountEdit.vue | 264 | field-label | `label=password` |
| src/components/panel/AccountEdit.vue | 246 | field-label | `label=username` |
| src/components/panel/AccountEdit.vue | 239, 250, 259 | placeholder | `placeholder=No Value` |
| src/components/panel/AccountEdit.vue | 268 | placeholder | `placeholder=passwordPlaceholder` |
| src/components/panel/CardDetails.vue | 238 | a11y | `alt=Card icon` |
| src/components/panel/CardDetails.vue | 274 | a11y | `aria-label=`Toggle ${field.label} visibility`` |
| src/components/panel/CardDetails.vue | 224 | a11y | `aria-label=Card Menu` |
| src/components/panel/CardDetails.vue | 205 | a11y | `aria-label=Favourite` |
| src/components/panel/CardDetails.vue | 217 | copy | `Edit` |
| src/components/panel/CardDetails.vue | 287 | copy | `tags` |
| src/components/panel/CardDetails.vue | 274 | dynamic | `:aria-label=`Toggle ${field.label} visibility`` |
| src/components/panel/CardDetails.vue | 266 | dynamic | `:label=field.label` |
| src/components/panel/CardDetails.vue | 189 | empty/state | `No card found.` |
| src/components/panel/CardDetails.vue | 254 | field-label | `label=brand` |
| src/components/panel/CardDetails.vue | 253 | field-label | `label=cardholder` |
| src/components/panel/CardDetails.vue | 256 | field-label | `label=expiry` |
| src/components/panel/CardDetails.vue | 266 | field-label | `label=field.label` |
| src/components/panel/CardEdit.vue | 243 | a11y | `aria-label=Click to upload card icon` |
| src/components/panel/CardEdit.vue | 233 | copy | `Cancel` |
| src/components/panel/CardEdit.vue | 230 | copy | `Editing` |
| src/components/panel/CardEdit.vue | 234 | copy | `Save` |
| src/components/panel/CardEdit.vue | 325 | copy | `tags` |
| src/components/panel/CardEdit.vue | 293 | dynamic | `:placeholder=secretPlaceholder('card_number')` |
| src/components/panel/CardEdit.vue | 317 | dynamic | `:placeholder=secretPlaceholder('pin')` |
| src/components/panel/CardEdit.vue | 305 | dynamic | `:placeholder=secretPlaceholder('security_code')` |
| src/components/panel/CardEdit.vue | 225 | empty/state | `No card found.` |
| src/components/panel/CardEdit.vue | 260 | field-label | `label=brand` |
| src/components/panel/CardEdit.vue | 289 | field-label | `label=card number` |
| src/components/panel/CardEdit.vue | 250 | field-label | `label=cardholder name` |
| src/components/panel/CardEdit.vue | 269 | field-label | `label=expiry month` |
| src/components/panel/CardEdit.vue | 277 | field-label | `label=expiry year` |
| src/components/panel/CardEdit.vue | 313 | field-label | `label=pin` |
| src/components/panel/CardEdit.vue | 301 | field-label | `label=security code` |
| src/components/panel/CardEdit.vue | 273 | placeholder | `placeholder=e.g. 07` |
| src/components/panel/CardEdit.vue | 281 | placeholder | `placeholder=e.g. 2030` |
| src/components/panel/CardEdit.vue | 264 | placeholder | `placeholder=e.g. Visa` |
| src/components/panel/CardEdit.vue | 255 | placeholder | `placeholder=Name on card` |
| src/components/panel/CardEdit.vue | 293 | placeholder | `placeholder=secretPlaceholder('card_number')` |
| src/components/panel/CardEdit.vue | 317 | placeholder | `placeholder=secretPlaceholder('pin')` |
| src/components/panel/CardEdit.vue | 305 | placeholder | `placeholder=secretPlaceholder('security_code')` |
| src/components/panel/IdentityDetails.vue | 167 | a11y | `alt=Identity icon` |
| src/components/panel/IdentityDetails.vue | 134 | a11y | `aria-label=Favourite` |
| src/components/panel/IdentityDetails.vue | 153 | a11y | `aria-label=Identity Menu` |
| src/components/panel/IdentityDetails.vue | 146 | copy | `Edit` |
| src/components/panel/IdentityDetails.vue | 202 | copy | `tags` |
| src/components/panel/IdentityDetails.vue | 118 | empty/state | `No identity found.` |
| src/components/panel/IdentityDetails.vue | 190 | field-label | `label=address line 1` |
| src/components/panel/IdentityDetails.vue | 192 | field-label | `label=address line 2` |
| src/components/panel/IdentityDetails.vue | 194 | field-label | `label=city` |
| src/components/panel/IdentityDetails.vue | 198 | field-label | `label=country` |
| src/components/panel/IdentityDetails.vue | 184 | field-label | `label=email` |
| src/components/panel/IdentityDetails.vue | 181 | field-label | `label=full name` |
| src/components/panel/IdentityDetails.vue | 187 | field-label | `label=phone` |
| src/components/panel/IdentityDetails.vue | 196 | field-label | `label=postal code` |
| src/components/panel/IdentityEdit.vue | 125 | a11y | `aria-label=Click to upload identity icon` |
| src/components/panel/IdentityEdit.vue | 115 | copy | `Cancel` |
| src/components/panel/IdentityEdit.vue | 112 | copy | `Editing` |
| src/components/panel/IdentityEdit.vue | 116 | copy | `Save` |
| src/components/panel/IdentityEdit.vue | 195 | copy | `tags` |
| src/components/panel/IdentityEdit.vue | 107 | empty/state | `No identity found.` |
| src/components/panel/IdentityEdit.vue | 160 | field-label | `label=address line 1` |
| src/components/panel/IdentityEdit.vue | 168 | field-label | `label=address line 2` |
| src/components/panel/IdentityEdit.vue | 175 | field-label | `label=city` |
| src/components/panel/IdentityEdit.vue | 186 | field-label | `label=country` |
| src/components/panel/IdentityEdit.vue | 142 | field-label | `label=email` |
| src/components/panel/IdentityEdit.vue | 132 | field-label | `label=full name` |
| src/components/panel/IdentityEdit.vue | 151 | field-label | `label=phone` |
| src/components/panel/IdentityEdit.vue | 178 | field-label | `label=postal code` |
| src/components/panel/IdentityEdit.vue | 155 | placeholder | `placeholder=+1 555 0000` |
| src/components/panel/IdentityEdit.vue | 172 | placeholder | `placeholder=Apartment, suite, unit…` |
| src/components/panel/IdentityEdit.vue | 175 | placeholder | `placeholder=City` |
| src/components/panel/IdentityEdit.vue | 190 | placeholder | `placeholder=Country` |
| src/components/panel/IdentityEdit.vue | 146 | placeholder | `placeholder=email@example.com` |
| src/components/panel/IdentityEdit.vue | 137 | placeholder | `placeholder=Full Name` |
| src/components/panel/IdentityEdit.vue | 182 | placeholder | `placeholder=Postal Code` |
| src/components/panel/IdentityEdit.vue | 164 | placeholder | `placeholder=Street Address` |
| src/components/panel/ItemList.vue | 248 | a11y | `alt=Item icon` |
| src/components/panel/ItemList.vue | 219 | a11y | `aria-label=
          sortCategory === 'date'
            ? sortAsc
              ? 'Oldest First'
              : 'Newest First'
            : sortAsc
              ? 'A-Z'
              : 'Z-A'
        ` |
| src/components/panel/ItemList.vue | 236 | copy | `New Item` |
| src/components/panel/ItemList.vue | 219 | dynamic | `:aria-label=sortCategory === 'date' ? sortAsc ? 'Oldest First' : 'Newest First' : sortAsc ? 'A-Z' : 'Z-A'` |
| src/components/panel/ItemList.vue | 235 | empty/state | `Add your first item to get started.` |
| src/components/panel/ItemList.vue | 233 | empty/state | `No items found` |
| src/components/panel/ItemPanel.vue | 63 | empty/state | `Select an item to view details` |
| src/components/panel/NoteDetails.vue | 169 | a11y | `alt=Note icon` |
| src/components/panel/NoteDetails.vue | 133 | a11y | `aria-label=Favourite` |
| src/components/panel/NoteDetails.vue | 152 | a11y | `aria-label=Note Menu` |
| src/components/panel/NoteDetails.vue | 186 | copy | `body` |
| src/components/panel/NoteDetails.vue | 145 | copy | `Edit` |
| src/components/panel/NoteDetails.vue | 191 | copy | `tags` |
| src/components/panel/NoteDetails.vue | 117 | empty/state | `No note found.` |
| src/components/panel/NoteEdit.vue | 103 | a11y | `aria-label=Click to upload note icon` |
| src/components/panel/NoteEdit.vue | 120 | copy | `body` |
| src/components/panel/NoteEdit.vue | 93 | copy | `Cancel` |
| src/components/panel/NoteEdit.vue | 90 | copy | `Editing` |
| src/components/panel/NoteEdit.vue | 94 | copy | `Save` |
| src/components/panel/NoteEdit.vue | 132 | copy | `tags` |
| src/components/panel/NoteEdit.vue | 85 | empty/state | `No note found.` |
| src/components/panel/NoteEdit.vue | 110 | field-label | `label=title` |
| src/components/panel/NoteEdit.vue | 114, 125 | placeholder | `placeholder=No Value` |
| src/components/ui/AboutAppModal.vue | 30 | copy | `, and` |
| src/components/ui/AboutAppModal.vue | 28 | copy | `A desktop application built with` |
| src/components/ui/AboutAppModal.vue | 37 | copy | `Close` |
| src/components/ui/AboutAppModal.vue | 30 | copy | `Tauri` |
| src/components/ui/AboutAppModal.vue | 30 | copy | `TypeScript` |
| src/components/ui/AboutAppModal.vue | 30 | copy | `Vue` |
| src/components/ui/AlertModal.vue | 50 | copy | `Cancel` |
| src/components/ui/AlertModal.vue | 37 | copy | `to confirm` |
| src/components/ui/AlertModal.vue | 36 | copy | `Type` |
| src/components/ui/AlertModal.vue | 44 | dynamic | `:placeholder=confirmationValue` |
| src/components/ui/AlertModal.vue | 44 | placeholder | `placeholder=confirmationValue` |
| src/components/ui/ColorPicker.vue | 44 | a11y | `aria-label=color.name` |
| src/components/ui/ColorPicker.vue | 44 | dynamic | `:aria-label=color.name` |
| src/components/ui/IconUpload.vue | 58 | a11y | `alt=` |
| src/components/ui/IconUpload.vue | 53 | a11y | `aria-label=ariaLabel` |
| src/components/ui/IconUpload.vue | 53 | dynamic | `:aria-label=ariaLabel` |
| src/components/ui/Input.vue | 85 | a11y | `aria-label=showPassword ? 'Hide password' : 'Show password'` |
| src/components/ui/Input.vue | 85 | dynamic | `:aria-label=showPassword ? 'Hide password' : 'Show password'` |
| src/components/ui/Input.vue | 75 | dynamic | `:placeholder=placeholder` |
| src/components/ui/Input.vue | 75 | placeholder | `placeholder=placeholder` |
| src/components/ui/ItemField.vue | 137 | a11y | `aria-label=`Copy ${label}`` |
| src/components/ui/ItemField.vue | 126 | copy | `Copied!` |
| src/components/ui/ItemField.vue | 137 | dynamic | `:aria-label=`Copy ${label}`` |
| src/components/ui/ItemField.vue | 117 | dynamic | `:placeholder=placeholder` |
| src/components/ui/ItemField.vue | 117 | placeholder | `placeholder=placeholder` |
| src/components/ui/MoveItemModal.vue | 108 | copy | `Cancel` |
| src/components/ui/MoveItemModal.vue | 80 | copy | `Move to Vault` |
| src/components/ui/MoveItemModal.vue | 91 | copy | `vault` |
| src/components/ui/MoveItemModal.vue | 102 | empty/state | `No other unlocked vaults available to move this item to.` |
| src/components/ui/NewAccountForm.vue | 109 | a11y | `aria-label=Click to upload account icon` |
| src/components/ui/NewAccountForm.vue | 174 | copy | `Cancel` |
| src/components/ui/NewAccountForm.vue | 175 | copy | `Create` |
| src/components/ui/NewAccountForm.vue | 103 | copy | `New Account` |
| src/components/ui/NewAccountForm.vue | 117 | copy | `vault` |
| src/components/ui/NewAccountForm.vue | 128 | field-label | `label=display name` |
| src/components/ui/NewAccountForm.vue | 147 | field-label | `label=email` |
| src/components/ui/NewAccountForm.vue | 156 | field-label | `label=password` |
| src/components/ui/NewAccountForm.vue | 137 | field-label | `label=username` |
| src/components/ui/NewAccountForm.vue | 132 | placeholder | `placeholder=Display Name` |
| src/components/ui/NewAccountForm.vue | 151 | placeholder | `placeholder=email@example.com` |
| src/components/ui/NewAccountForm.vue | 160 | placeholder | `placeholder=No Value` |
| src/components/ui/NewAccountForm.vue | 142 | placeholder | `placeholder=Username` |
| src/components/ui/NewCardForm.vue | 139 | a11y | `aria-label=Click to upload card icon` |
| src/components/ui/NewCardForm.vue | 232 | copy | `Cancel` |
| src/components/ui/NewCardForm.vue | 233 | copy | `Create` |
| src/components/ui/NewCardForm.vue | 133 | copy | `New Card` |
| src/components/ui/NewCardForm.vue | 146 | copy | `vault` |
| src/components/ui/NewCardForm.vue | 167 | field-label | `label=brand` |
| src/components/ui/NewCardForm.vue | 195 | field-label | `label=card number` |
| src/components/ui/NewCardForm.vue | 157 | field-label | `label=cardholder name` |
| src/components/ui/NewCardForm.vue | 176 | field-label | `label=expiry month` |
| src/components/ui/NewCardForm.vue | 185 | field-label | `label=expiry year` |
| src/components/ui/NewCardForm.vue | 219 | field-label | `label=pin` |
| src/components/ui/NewCardForm.vue | 207 | field-label | `label=security code` |
| src/components/ui/NewCardForm.vue | 181 | placeholder | `placeholder=e.g. 07` |
| src/components/ui/NewCardForm.vue | 190 | placeholder | `placeholder=e.g. 2030` |
| src/components/ui/NewCardForm.vue | 171 | placeholder | `placeholder=e.g. Visa` |
| src/components/ui/NewCardForm.vue | 162 | placeholder | `placeholder=Name on card` |
| src/components/ui/NewCardForm.vue | 199, 211, 223 | placeholder | `placeholder=No Value` |
| src/components/ui/NewIdentityForm.vue | 89 | a11y | `aria-label=Click to upload identity icon` |
| src/components/ui/NewIdentityForm.vue | 177 | copy | `Cancel` |
| src/components/ui/NewIdentityForm.vue | 178 | copy | `Create` |
| src/components/ui/NewIdentityForm.vue | 83 | copy | `New Identity` |
| src/components/ui/NewIdentityForm.vue | 96 | copy | `vault` |
| src/components/ui/NewIdentityForm.vue | 135 | field-label | `label=address line 1` |
| src/components/ui/NewIdentityForm.vue | 143 | field-label | `label=address line 2` |
| src/components/ui/NewIdentityForm.vue | 151 | field-label | `label=city` |
| src/components/ui/NewIdentityForm.vue | 167 | field-label | `label=country` |
| src/components/ui/NewIdentityForm.vue | 117 | field-label | `label=email` |
| src/components/ui/NewIdentityForm.vue | 107 | field-label | `label=full name` |
| src/components/ui/NewIdentityForm.vue | 126 | field-label | `label=phone` |
| src/components/ui/NewIdentityForm.vue | 159 | field-label | `label=postal code` |
| src/components/ui/NewIdentityForm.vue | 130 | placeholder | `placeholder=+1 555 0000` |
| src/components/ui/NewIdentityForm.vue | 147 | placeholder | `placeholder=Apartment, suite, unit…` |
| src/components/ui/NewIdentityForm.vue | 155 | placeholder | `placeholder=City` |
| src/components/ui/NewIdentityForm.vue | 171 | placeholder | `placeholder=Country` |
| src/components/ui/NewIdentityForm.vue | 121 | placeholder | `placeholder=email@example.com` |
| src/components/ui/NewIdentityForm.vue | 112 | placeholder | `placeholder=Full Name` |
| src/components/ui/NewIdentityForm.vue | 163 | placeholder | `placeholder=Postal Code` |
| src/components/ui/NewIdentityForm.vue | 139 | placeholder | `placeholder=Street Address` |
| src/components/ui/NewItemModal.vue | 112 | copy | `Cancel` |
| src/components/ui/NewItemModal.vue | 88 | copy | `New Item` |
| src/components/ui/NewNoteForm.vue | 76 | a11y | `aria-label=Click to upload note icon` |
| src/components/ui/NewNoteForm.vue | 105 | copy | `body` |
| src/components/ui/NewNoteForm.vue | 119 | copy | `Cancel` |
| src/components/ui/NewNoteForm.vue | 120 | copy | `Create` |
| src/components/ui/NewNoteForm.vue | 70 | copy | `New Note` |
| src/components/ui/NewNoteForm.vue | 84 | copy | `vault` |
| src/components/ui/NewNoteForm.vue | 95 | field-label | `label=title` |
| src/components/ui/NewNoteForm.vue | 110 | placeholder | `placeholder=Start typing…` |
| src/components/ui/NewNoteForm.vue | 99 | placeholder | `placeholder=Title` |
| src/components/ui/TagList.vue | 77 | a11y | `aria-label=Add tag` |
| src/components/ui/TagList.vue | 56 | a11y | `aria-label=Remove tag` |
| src/components/ui/TagList.vue | 52 | empty/state | `No tags.` |
| src/components/ui/TagList.vue | 72 | placeholder | `placeholder=Tag name...` |
| src/components/ui/VaultModal.vue | 91 | copy | `Cancel` |
| src/components/ui/VaultModal.vue | 76 | field-label | `label=name` |
| src/components/ui/VaultModal.vue | 81 | placeholder | `placeholder=Vault Name` |
| src/components/views/AuthView.vue | 19 | a11y | `aria-label=Back` |
| src/components/views/LoginView.vue | 92, 131 | a11y | `alt=User icon` |
| src/components/views/LoginView.vue | 143 | a11y | `aria-label=New User` |
| src/components/views/LoginView.vue | 130 | a11y | `aria-label=user.name` |
| src/components/views/LoginView.vue | 115 | copy | `Loading...` |
| src/components/views/LoginView.vue | 147 | copy | `New User` |
| src/components/views/LoginView.vue | 116 | copy | `Unlock` |
| src/components/views/LoginView.vue | 130 | dynamic | `:aria-label=user.name` |
| src/components/views/LoginView.vue | 103 | placeholder | `placeholder=Enter your master password...` |
| src/components/views/RegisterView.vue | 67 | copy | `Create & Unlock` |
| src/components/views/RegisterView.vue | 66 | copy | `Creating...` |
| src/components/views/RegisterView.vue | 55 | placeholder | `placeholder=Enter a new master password...` |
| src/components/views/RegisterView.vue | 47 | placeholder | `placeholder=Enter a new user name...` |
| src/components/views/SettingsView.vue | 135, 143 | a11y/tooltip | `title=Coming soon` |
| src/components/views/SettingsView.vue | 82 | a11y | `aria-label=Back` |
| src/components/views/SettingsView.vue | 101 | a11y | `aria-label=Click to upload profile picture` |
| src/components/views/SettingsView.vue | 152 | copy | `Danger Zone` |
| src/components/views/SettingsView.vue | 158 | copy | `Delete Account` |
| src/components/views/SettingsView.vue | 145 | copy | `Export Vaults` |
| src/components/views/SettingsView.vue | 127 | copy | `Import or export your vaults. Coming soon.` |
| src/components/views/SettingsView.vue | 137 | copy | `Import Vaults` |
| src/components/views/SettingsView.vue | 153 | copy | `Permanently delete your account from this device. This can't be undone.` |
| src/components/views/SettingsView.vue | 94 | copy | `Profile` |
| src/components/views/SettingsView.vue | 88 | copy | `Settings` |
| src/components/views/SettingsView.vue | 126 | copy | `Vault Data` |
| src/components/views/SettingsView.vue | 106 | field-label | `label=name` |
| src/components/views/SettingsView.vue | 111 | placeholder | `placeholder=Your name` |

