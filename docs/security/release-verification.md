# Release verification

What the release-side checks can and cannot establish. Companion to
`audit-checklist.md` (T-09, T-15, 13.4.1, 13.4.2) and `security-level.md`.

## 1. Build

`yarn tauri build` at `bdea025` (2026-11-28; the audit re-run is `a41cde1`, and
the only delta is two dead-code annotations). The build succeeded:

- `src-tauri/target/release/lockr.exe`
- `src-tauri/target/release/bundle/msi/Lockr_1.2.0_x64_en-US.msi` (4,419,584 bytes)
- `src-tauri/target/release/bundle/nsis/Lockr_1.2.0_x64-setup.exe` (3,073,603 bytes)

SHA-256:

| Artefact | SHA-256 |
|---|---|
| MSI | `9D5889B462414E3EFE87FA1E2908B2B05C5BC89114EA86E7D9ADCB685360230B` |
| NSIS | `F83FE200490702B87ED48C8E48205F524352E1E84FDA22C4D0C07DCA3648424C` |

## 2. Signing (T-15) — deferred

Both artefacts report `NotSigned` from `Get-AuthenticodeSignature`; there is no
signer certificate. **T-15 is left for a later change**: no signing pipeline is
part of this branch. The row is recorded as ❌ deviated in `audit-checklist.md`
(a deferred control is a deviation, not an unmeasured row); this branch makes no
release.

## 3. What the build does verify

- **Source maps (13.4.2, met):** `dist/` contains no `*.map` and no
  `sourceMappingURL`, and `static:bundle-sourcemaps` passes on the built
  bundle. `build.sourcemap` follows `TAURI_ENV_DEBUG`, so a release build does
  not enable them.
- **Devtools feature (T-09, met):** `src-tauri/Cargo.toml` has no `devtools`
  feature and `static:devtools-absent` passes. The release build was launched
  and F12, Ctrl+Shift+I and the context menu produced no inspector.
- **Bundle secrets:** `static:bundle-secrets` finds no `logo.dev`,
  `VITE_LOGO_API_TOKEN`, seed fixture or test token in `dist/`.

## 4. Manual checks and residual

The release-side unchecked rows were closed on 2026-11-30:

| Row | Result |
|---|---|
| T-09 | **Met.** Launched the release build; F12, Ctrl+Shift+I and the context menu produced no inspector. |
| 13.4.1 | **Met.** `msiexec /a` extract of the MSI contains exactly `PFiles\Lockr\lockr.exe` — no VCS metadata, source maps or extra files. The NSIS installer wraps the same executable. |
| 13.4.2 | **Met.** Same launch: no debug menu, console or inspector; `dist/` has no source maps and `build.sourcemap` follows `TAURI_ENV_DEBUG`. |
| T-15 | **Deferred (deviated).** Unsigned artefacts; a code-signing certificate and a signed build are required. Recorded as ❌ in `audit-checklist.md`. |

The audit rung stays **assessed against L2**: T-15 is deviated (deferred), 3.4.5 and 11.2.2 are partial,
and the standing policy deviations (6.2.12, 6.3.3, 16.3.2, 16.3.4) remain. No higher claim is made.

## 5. Reproduce

```powershell
yarn tauri build
Get-AuthenticodeSignature src-tauri/target/release/bundle/msi/*.msi, src-tauri/target/release/bundle/nsis/*.exe
Get-FileHash src-tauri/target/release/bundle/msi/*.msi, src-tauri/target/release/bundle/nsis/*.exe -Algorithm SHA256
yarn test:compliance
```
