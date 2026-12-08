# Supply chain

Inventory, audit gates and remediation windows for Lockr's third-party code. This is the fix
reference for F-24 (SBOM and inventory), F-25 (dependency-audit gate) and F-26 (dead network path and
token) in `../archive/security/1.2.0/findings.md`.

The rule in one line: **every resolved package has a recorded identity, and a known vulnerability
blocks a merge rather than waiting for someone to notice it.**

## 1. What ships

Lockr resolves two dependency graphs:

| Graph | Source of truth | Covers |
|---|---|---|
| Renderer and build tooling | `yarn.lock` | npm packages, Vite, Vue, test and type tooling |
| Core | `src-tauri/Cargo.lock` | Rust crates, Tauri, Argon2id and AES-GCM |

The lockfiles are the authoritative inventory. They are committed, reviewed in every dependency PR
and resolved with no git, URL, file or portal sources (see
`../archive/security/1.2.0/research/bundle-and-dependencies.md` §2). The generated SBOM is the same inventory in a format an
assessor can consume.

## 2. SBOM

`yarn sbom` runs `scripts/sbom.mjs` and writes a CycloneDX 1.5 document to
`docs/security/sbom.json`. The generator is dependency-free: it reads `yarn.lock` and
`src-tauri/Cargo.lock` directly, so it runs locally and in CI without downloading a tool or
uploading the tree to a service. Its serial number is derived from the sorted component purls, so
the same lockfiles produce the same SBOM.

The SBOM's root component uses the Tauri app version from `src-tauri/tauri.conf.json`, which is
the version the release artefact carries. The generated file is **gitignored**:

```
docs/security/sbom.json
sbom/
*.cdx.json
*.spdx.json
```

It is never committed. CI writes it once and uploads it as the `lockr-sbom` workflow artifact. The
release workflow attaches the same file to the draft release as `lockr-sbom.cdx.json`. A reviewer
can regenerate it from the lockfiles at any commit with `yarn sbom`.

At the G10 head the generator resolves roughly 790 components across the two graphs. The component
set, not that count, is the inventory: adding or removing a dependency changes the SBOM.

## 3. Audit commands

| Command | What it checks | Where it runs |
|---|---|---|
| `yarn npm audit` (`yarn audit`) | Direct dependencies of the active workspace, all severities (Yarn's default) | `static:deps-audit` and CI |
| `yarn audit:all` | Direct and transitive dependencies across all workspaces | Manual or scheduled review |
| `yarn audit:rust` (`cargo audit --file src-tauri/Cargo.lock`) | The Rust graph against the RustSec advisory database | The `Rust dependency audit` CI step (via `yarn audit:rust`) |

`yarn npm audit` fails on any direct-dependency advisory. `cargo audit` fails on vulnerabilities and
reports `unmaintained`, `unsound` and `yanked` warnings without failing the step. There is no
vulnerability allowlist today: a vulnerability is either fixed by upgrading or recorded here with a
reason, the affected package and a removal date.

`yarn audit:all` is not a merge gate. At the G10 head it reports advisories in dev/build-only
transitive packages (`node-gyp`/`tar`/`undici`, `postcss`/`nanoid`/`source-map-js`, `svgo`,
`minimatch`/`brace-expansion`, `glob`, and Vue's server renderer). None is in the shipped bundle;
they are reviewed on the same 7/30/90-day windows and resolved by the next dependency update. The
direct gate is what blocks a merge today, because `vite` — the finding that created this gate — is a
direct devDependency.

The Rust lockfile update also moved `plist` 1.9.0 to 1.10.5 (which brought `base64` 0.23.1),
`form_urlencoded` 1.2.2 to 1.2.3, and re-resolved five `windows-sys` dependents from 0.61.2 to
0.59.0. Those are resolution changes from the same `cargo update`, not separate advisories.

The first `cargo audit` run at the G10 head found seven vulnerabilities. The same lockfile update
also cleared the `tokio` unsound warning and the yanked `pin-project-lite`:

| Crate | Before | After | Advisory / warning |
|---|---|---|---|
| `cookie` | 0.18.1 | 0.18.3 | RUSTSEC-2026-0594 |
| `ctutils` | 0.4.2 | 0.4.9 | RUSTSEC-2026-0385 |
| `quick-xml` | 0.39.4 | 0.42.0 (via `plist` 1.10.5) | RUSTSEC-2026-0194, RUSTSEC-2026-0195 |
| `serde_json` | 1.0.150 | 1.0.157 | RUSTSEC-2026-0649, RUSTSEC-2026-0650 |
| `url` | 2.5.8 | 2.5.9 | RUSTSEC-2026-0592 |
| `tokio` | 1.52.3 | 1.54.1 | RUSTSEC-2026-0386 (unsound warning) |
| `pin-project-lite` | 0.2.17 | 0.2.19 | yanked warning |

The remaining `cargo audit` warnings at that head are not vulnerabilities and do not fail the step:

| Crate | Warning | Disposition |
|---|---|---|
| `chrono` 0.4.45 | unmaintained | Direct timestamp dependency; migration is tracked separately. No advisory applies. |
| `proc-macro-error` 1.0.4 | unmaintained | Build-time transitive through Tauri. |
| `unic-char-property`, `unic-char-range`, `unic-common`, `unic-ucd-ident`, `unic-ucd-version` 0.9.0 | unmaintained | Transitive through Tauri. |
| `glib` 0.18.5 | unsound | Linux GTK transitive through Tauri; the affected iterator impls are not used by Lockr. |
| `chacha20` 0.10.1 | yanked | Transitive; the locked version is retained until the dependent updates. |

A warning moves to a vulnerability, or a new one appears, on the next audit run. The 7/30/90-day
windows below apply to the vulnerability gate, not to a warning that has no advisory.

## 4. Remediation timeframe

The clock starts when the advisory is published or when CI first reports it, whichever is later.

| Severity | Window | Action |
|---|---|---|
| Critical | 7 days | Patch, upgrade, or remove the component; block the release |
| High | 7 days | Patch, upgrade, or remove the component; block the release |
| Moderate | 30 days | Upgrade in the next dependency change; block the release if the window closes |
| Low | 90 days | Include in the next scheduled dependency update |

The direct npm gate is stricter than the table: `yarn npm audit` blocks any direct-dependency
advisory, including low, so a merge cannot quietly carry one past its window. The full-graph audit
is reviewed on the same windows. `cargo audit` reports every RustSec advisory. A temporary exception
must be added here with the advisory id, the reason the component cannot move and the date the
exception expires.

## 5. Verification

| Check | Covers |
|---|---|
| `static:deps-audit` | `yarn npm audit` is clean, the compliance workflow runs `yarn audit:rust`, and this document states the 7/30/90-day windows (F-25) |
| `static:deps-inventory` | The generator produces a valid CycloneDX 1.5 SBOM with unique purls, the expected components and the Tauri app version; the output is gitignored; CI generates and uploads it and the release attaches it under the Tauri version tag (F-24) |
| `static:bundle-secrets` | `dist/` has zero hits for the token, `logo.dev`, the function, the seed fixture and the fixture password; `src/` has zero hits for the token, `logo.dev` and `fetchBrandLogoAsBase64`; any local `.env` has zero hits for the token (F-26) |

`static:bundle-secrets` still runs after `yarn build`; it inspects the built bundle as well as the
source tree.

## 6. Out of scope

- Installer code signing (T-15). There is no signing pipeline or signed artefact; it remains a
  recorded deviation.
- Committing generated SBOM output. The SBOM is reproducible from the lockfiles, and a committed
  copy would go stale between releases.
