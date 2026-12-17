<p align="center">
  <img src="banner.png" alt="Project Banner" width="1200">
</p>

![GitHub Build](https://img.shields.io/github/actions/workflow/status/DylanAlmond/lockr/publish.yml)
![GitHub Release](https://img.shields.io/github/v/release/DylanAlmond/lockr?logo=github)
![GitHub Pre-Release](https://img.shields.io/github/v/release/DylanAlmond/lockr?include_prereleases&label=pre-release&logo=github)

## Introduction

Lockr is a secure, offline, cross-platform password vault built with Tauri, Rust, TypeScript, and Vue.js.

This application prioritizes security by keeping all business logic, state management, and cryptography on the Rust backend. The Vue frontend acts strictly as a "dumb" display layer, ensuring sensitive data is handled safely.

## Features

- **Multi-Vault Architecture**: Unlock and manage multiple vaults simultaneously (e.g., "Work" and "Personal"). Switch contexts seamlessly without re-entering passwords.
- **Lightning-Fast Cross-Vault Search**: A powerful in-memory filtering engine allows you to search across all open vaults instantly by username, email, or tags.
- **Flexible Organization**: Ditch rigid folder structures. Use a flat list of accounts organized by custom tags, favorites, and cross-vault text search.
- **Strong Encryption at Rest**: Vault data is encrypted using AES-256-GCM before hitting your hard drive.
- **Resistant Key Derivation**: Master passwords are hashed using Argon2id (64MB memory, 3 iterations), making brute-force attacks computationally infeasible.
- **Memory Safety**: Uses the `zeroize` crate and custom `Drop` implementations to ensure passwords and encryption keys are securely wiped from RAM when vaults are locked or swapped.
- **Zero-Knowledge Frontend**: The Vue UI never receives your passwords unless you explicitly request them. Decrypted vaults are stripped of secrets before crossing the Tauri bridge.
- **Local-First & Offline**: No servers, no cloud, no network requests. Your data stays on your machine.
- **Cross-Platform**: Built with Tauri, resulting in a small, native-feeling application for Windows, macOS, and Linux.

## Tech Stack

**Backend (Rust / Tauri)**

- `tauri`: Native windowing and IPC bridge.
- `aes-gcm`: Authenticated encryption.
- `argon2`: Password hashing and key derivation.
- `zeroize`: Secure memory zeroing.
- `serde` / `serde_json`: Efficient serialization.
- `uuid` / `chrono`: ID generation and timestamps.

**Frontend (Vue / TypeScript)**

- Vue 3 (Composition API)
- TypeScript
- `@tauri-apps/api` for IPC communication.

## Security Architecture

This project is built around a strict separation of concerns to minimize the attack surface:

1. **The Safe View Pattern**: The Rust backend maintains the true, decrypted `Vault` and `Account` structs. When sending data to the UI, it translates them into `SafeVault` and `SafeAccount` structs, intentionally stripping out all `secret` fields.
2. **On-Demand Decryption**: Passwords are only fetched individually via a dedicated `get_secret` command when the user explicitly requests to view or copy them.
3. **Multi-Vault Memory Management**: Unlocked vaults are held in a secure `HashMap` in RAM. When a specific vault is locked (or the app closes), the `Drop` trait is triggered, automatically cascading through that specific vault's structure and overwriting plain-text passwords with zeros before the memory is freed, without affecting other open vaults.

<p align="center">
  <img src="architechture-overview.png" alt="Architechture Overview" width="1200">
</p>

## Installation

### Requirements

| Platform | Minimum requirement |
|---|---|
| macOS | macOS 14 Sonoma or later (enforced by the bundle's `minimumSystemVersion`) |
| Windows | Windows 10 22H2 or later with WebView2 (Evergreen) |
| Linux | Ubuntu 22.04 or later / WebKitGTK 2.36+ (security-updated; requires CSS `:has()` support) |

Lockr's renderer targets Safari 15.4 / Chromium 105 CSS and uses `:has()` as its hard CSS floor.
On Linux, a boot capability gate shows a static English unsupported screen instead of starting the
app when the WebKitGTK runtime lacks `:has()` support. See
[docs/platform-support.md](docs/platform-support.md) for the support matrix, native E2E coverage
and the manual oldest-platform release checklist.

### Prerequisites

- [Node.js](https://nodejs.org/) 20.19+, 22.13+ or 24+ (CI pins Node 24; Yarn 4 via Corepack)
- [Rust](https://www.rust-lang.org/tools/install) (Latest stable)
- [Tauri CLI](https://tauri.app/v1/guides/getting-started/prerequisites)

### Build from Source

```bash
# Clone the repository
git clone https://github.com/DylanAlmond/lockr
cd lockr

# Install frontend dependencies
yarn install

# Run in development mode
yarn tauri dev
```

### Building for Production

```bash
# Build the optimized release binary
yarn tauri build
```

_The compiled installer/binary will be located in `src-tauri/target/release/bundle/`._

## Testing

```bash
yarn lint                     # ESLint, including i18n rules enforced at error
yarn i18n:check               # extraction drift + catalogue/registry/critical-key checks
yarn i18n:copy                # hardcoded copy and String(e) audit
yarn rtl:check                # physical-property guard for RTL
yarn test                     # vitest + @vue/test-utils + jsdom
yarn build                    # required before the bundle checks
yarn test:compliance          # static compliance checks
yarn test:e2e:typecheck       # type-check the native harness and specs
yarn test:e2e                 # native WebdriverIO suite; builds the debug app
yarn test:e2e --spec e2e/specs/visual-regression.spec.ts
                              # per-OS RTL/long-string visual matrix (#136)
yarn test:e2e --update-visual-baseline
                              # refresh the current OS's committed baselines
yarn test:e2e:release-posture # build the release profile and scan it for the debug-only driver
cargo test --manifest-path src-tauri/Cargo.toml
cargo test --manifest-path src-tauri/Cargo.toml --release test_search_stays_within_performance_budget
```

The native suite drives the real debug application through WebdriverIO and Tauri's embedded
WebDriver provider. CI runs it on Windows (WebView2), macOS (WKWebView) and Linux (WebKitGTK).
See [docs/native-e2e.md](docs/native-e2e.md) for prerequisites, coverage and limitations, and
[docs/platform-support.md](docs/platform-support.md) for supported targets and what remains
manual. Playwright is not used; see [ADR-0003](docs/adr/0003-native-e2e-harness.md). Release QA
for Arabic RTL, the `en-XA` pseudo-locale and the oldest supported platforms is tracked in
[docs/i18n/qa-checklist.md](docs/i18n/qa-checklist.md).

## Project Structure

```
├── src/                      # Vue Frontend
│   ├── assets/               # UI assets (icons, logos)
│   ├── components/           # UI components
│   ├── composables/          # Vue hooks (useVault, useUser)
│   ├── router/               # Vue Router
│   ├── types/                # Shared TypeScript interfaces
│   ├── style.css             # Global styling
│   |── main.ts               # Frontend entry
│   └── App.vue
└── src-tauri/                # Rust Backend
    ├── src/
    │   ├── main.rs           # Backend entry
    │   ├── lib.rs            # Tauri setup & command registration
    │   ├── commands.rs       # Tauri IPC bridge
    │   ├── models.rs         # Core data structures, Safe View Models, & Filter DTOs
    │   ├── vault_manager.rs  # Multi-vault state, business logic, & aggregation engine
    │   ├── user_manager.rs   # Unencrypted user profile persistence
    │   ├── crypto.rs         # Argon2 & AES-GCM implementations
    │   └── error.rs          # Custom error handling
    └── Cargo.toml
```

## Languages

The interface ships in British English (`en-GB`) with German (`de`), Spanish (`es`) and Arabic
(`ar`, right-to-left) available as Beta languages on the auth screen and in Settings. Beta
catalogues are complete for launch but await human review; see the
[translation guide](docs/i18n/README.md), the
[translation glossary](docs/i18n/translation-glossary.md) and the
[release QA checklist](docs/i18n/qa-checklist.md). The Arabic RTL and pseudo-locale visual
checklist and the oldest-platform manual pass are release sign-off steps; automated checks cover
copy, catalogues, errors, direction, search and the support floor.

## Contributing

Pull requests are welcome. For major changes, please open an issue first to discuss what you would like to change.

For translation contributions, read the [translation guide](docs/i18n/README.md), follow the
[translation glossary](docs/i18n/translation-glossary.md), and propose a new language with the
[locale issue form](.github/ISSUE_TEMPLATE/i18n-locale.yml).

## License

Copyright (c) 2026 Dylan Almond All rights reserved.
