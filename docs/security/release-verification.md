# Release verification

What the release-side checks can and cannot establish. Companion to
`audit-checklist.md` (T-09, T-15, 13.4.1, 13.4.2) and `security-level.md`.

## 1. Build

`yarn tauri build` produces:

- `src-tauri/target/release/lockr.exe`
- `src-tauri/target/release/bundle/msi/Lockr_<version>_x64_en-US.msi`
- `src-tauri/target/release/bundle/nsis/Lockr_<version>_x64-setup.exe`

### Builds assessed

Append-only: a new build adds a row, it never rewrites an earlier one. An audit
claim names the row it inspected, so a later build does not invalidate earlier
evidence. For a published release the GitHub release asset digests are
authoritative; this table records the local build an audit checked.

| Date | Commit | MSI (bytes) | NSIS (bytes) | Signature |
|---|---|---|---|---|
| 2026-11-30 | `e1cb9b2` | 4,452,352 | 3,095,064 | `NotSigned` |
| 2026-12-01 | 829dfd2 | 4,481,024 | 3,114,424 | `NotSigned` |

Installer formats embed build timestamps, so a size and signature identify one
build rather than a reproducible artefact. Digests, where needed, come from the
GitHub release assets; nothing here claims the next build will match.

The newest row (`829dfd2`) predates #97 (`92c079e`) and the 1.3.0 bump
(`c631f76`). The §3 checks are static and hold at HEAD; the §4 manual checks
were performed on that build and were not re-run after those commits, so they
evidence the code at `829dfd2`, not at HEAD. No SHA-256 is kept: #88 asked for
digests, and `0990cd2` superseded that request because a digest identifies one
timestamped build rather than a reproducible artefact.

### Format compatibility

From `92c079e` (#97) every save writes the tagged envelope
`Base64("LKRV" ‖ version(2) ‖ salt ‖ nonce ‖ ciphertext)`. A vault re-saved by
this build cannot be opened by v1.2.0 or earlier: the old reader takes the magic
as salt, derives the wrong key and reports "Wrong master password". The file is
intact and re-upgrading opens it, and a read alone does not rewrite the file, so
only vaults that have been written are affected. This is a one-way format change
and the next release note must say so. Details: `crypto-inventory.md` §3 and
ADR-0004.

## 2. Signing (T-15) — deferred

Every row in §1 reports `NotSigned` from `Get-AuthenticodeSignature`; there is
no signer certificate. **T-15 is left for a later change**: no signing pipeline
is part of this branch. The row is recorded as ❌ deviated in
`audit-checklist.md` (a deferred control is a deviation, not an unmeasured
row); this branch makes no release. Revisit when a signing pipeline or an
auto-update feed lands.

## 3. What the build does verify

These hold for any build of this tree, not for one build:

- **Source maps (13.4.2, met):** `dist/` contains no `*.map` and no
  `sourceMappingURL`, and `static:bundle-sourcemaps` passes on the built
  bundle. `build.sourcemap` follows `TAURI_ENV_DEBUG`, so a release build does
  not enable them.
- **Devtools feature (T-09, met):** `src-tauri/Cargo.toml` has no `devtools`
  feature and `static:devtools-absent` passes. The release build launches and
  runs; the inspector check below was performed on the `bdea025` build.
- **Bundle secrets:** `static:bundle-secrets` finds no `logo.dev`,
  `VITE_LOGO_API_TOKEN`, seed fixture or test token in `dist/`.

## 4. Manual checks and residual

The release-side unchecked rows were closed on 2026-11-30 and re-checked against
the `829dfd2` build in §1 (not at HEAD after #97 or the 1.3.0 bump):

| Row | Result |
|---|---|
| T-09 | **Met.** `static:devtools-absent` pins the compile-time property, and the release build launches and runs. The F12 / Ctrl+Shift+I / context-menu check was performed on the `bdea025` build of the same lineage. |
| 13.4.1 | **Met.** `msiexec /a` extract of the MSI contains `PFiles\Lockr\lockr.exe` and the copied MSI, nothing else — no VCS metadata, source maps or extra files. The NSIS installer wraps the same executable. |
| 13.4.2 | **Met.** Same launch: no debug menu, console or inspector; `dist/` has no source maps and `build.sourcemap` follows `TAURI_ENV_DEBUG`. |
| T-15 | **Deferred (deviated).** Unsigned artefacts; a code-signing certificate and a signed build are required. Recorded as ❌ in `audit-checklist.md`. |

The audit rung stays **assessed against L2**: T-15 is deviated (deferred),
6.2.12/7.3.1 are partial, and the single-factor choice (6.3.3) remains.
No higher claim is made.

## 5. Reproduce

This works for any version; it picks the newest bundle rather than naming one.

```powershell
yarn tauri build

$msi  = Get-ChildItem 'src-tauri/target/release/bundle/msi/*.msi' |
          Sort-Object LastWriteTime -Descending | Select-Object -First 1
$nsis = Get-ChildItem 'src-tauri/target/release/bundle/nsis/*-setup.exe' |
          Sort-Object LastWriteTime -Descending | Select-Object -First 1

Get-Item $msi, $nsis | Select-Object Name, Length
Get-AuthenticodeSignature $msi, $nsis

# 13.4.1: administrative install, then list the payload.
$dest = Join-Path $env:TEMP 'lockr-msi-extract'
Remove-Item -Recurse -Force $dest -ErrorAction SilentlyContinue
msiexec /a $msi.FullName /qn TARGETDIR="$dest"
Get-ChildItem $dest -Recurse -File |
  ForEach-Object { $_.FullName.Substring($dest.Length + 1) }

yarn test:compliance
```

The extraction lists `PFiles\Lockr\lockr.exe` plus the MSI the administrative
install copies into `TARGETDIR`; no other file is present.
