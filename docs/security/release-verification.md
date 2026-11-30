# Release verification

What the release-side checks can and cannot establish. Companion to
`audit-checklist.md` (T-09, T-15, 13.4.1, 13.4.2) and `security-level.md`.

## 1. Build

`yarn tauri build` at `e1cb9b2` (2026-11-30; the audit remediation head before
it is `76bd962`). The build succeeded:

- `src-tauri/target/release/lockr.exe`
- `src-tauri/target/release/bundle/msi/Lockr_1.2.0_x64_en-US.msi` (4,452,352 bytes)
- `src-tauri/target/release/bundle/nsis/Lockr_1.2.0_x64-setup.exe` (3,095,064 bytes)

SHA-256:

| Artefact | SHA-256 |
|---|---|
| MSI | `07A9F9983CBFCD422AB315EA03BAD6D5A9203A56EBC3DE699461AF1B402BDFF6` |
| NSIS | `8CD358174E9635EBECD04115F3191EB29E39587A5C0822936A6DC1378AF390E0` |

These hashes are for this pinned commit only: MSI/NSIS embed build timestamps,
so a rebuild is not byte-identical even from the same tree. They are evidence
that the recorded artefacts existed, not a reproducible-build claim.

## 2. Signing (T-15) — deferred

Both artefacts report `NotSigned` from `Get-AuthenticodeSignature`; there is no
signer certificate. **T-15 is left for a later change**: no signing pipeline is
part of this branch. The row is recorded as ❌ deviated in `audit-checklist.md`
(a deferred control is a deviation, not an unmeasured row); this branch makes no
release. Revisit when a signing pipeline or an auto-update feed lands.

## 3. What the build does verify

- **Source maps (13.4.2, met):** `dist/` contains no `*.map` and no
  `sourceMappingURL`, and `static:bundle-sourcemaps` passes on the built
  bundle. `build.sourcemap` follows `TAURI_ENV_DEBUG`, so a release build does
  not enable them.
- **Devtools feature (T-09, met):** `src-tauri/Cargo.toml` has no `devtools`
  feature and `static:devtools-absent` passes on this tree. The release build
  launches and runs; the inspector check below was performed on the earlier
  `bdea025` build of the same lineage.
- **Bundle secrets:** `static:bundle-secrets` finds no `logo.dev`,
  `VITE_LOGO_API_TOKEN`, seed fixture or test token in `dist/`.

## 4. Manual checks and residual

The release-side unchecked rows were closed on 2026-11-30:

| Row | Result |
|---|---|
| T-09 | **Met.** `static:devtools-absent` pins the compile-time property on this tree, and the release build launches and runs (`e1cb9b2`). The F12 / Ctrl+Shift+I / context-menu check was performed on the `bdea025` build of the same lineage. |
| 13.4.1 | **Met.** `msiexec /a` extract of the `e1cb9b2` MSI contains `PFiles\Lockr\lockr.exe` (12,575,744 bytes) and the copied MSI, nothing else — no VCS metadata, source maps or extra files. The NSIS installer wraps the same executable. |
| 13.4.2 | **Met.** Same launch: no debug menu, console or inspector; `dist/` has no source maps and `build.sourcemap` follows `TAURI_ENV_DEBUG`. |
| T-15 | **Deferred (deviated).** Unsigned artefacts; a code-signing certificate and a signed build are required. Recorded as ❌ in `audit-checklist.md`. |

The audit rung stays **assessed against L2**: T-15 is deviated (deferred), 3.4.5 and 11.2.2 are partial,
and the standing policy deviations (6.2.12, 6.3.3, 16.3.2, 16.3.4) remain. No higher claim is made.

## 5. Reproduce

```powershell
yarn tauri build

$msi  = 'src-tauri/target/release/bundle/msi/Lockr_1.2.0_x64_en-US.msi'
$nsis = 'src-tauri/target/release/bundle/nsis/Lockr_1.2.0_x64-setup.exe'

Get-Item $msi, $nsis | Select-Object Name, Length
Get-FileHash $msi, $nsis -Algorithm SHA256
Get-AuthenticodeSignature $msi, $nsis

# 13.4.1: administrative install, then list the payload.
$dest = Join-Path $env:TEMP 'lockr-msi-extract'
Remove-Item -Recurse -Force $dest -ErrorAction SilentlyContinue
msiexec /a $msi /qn TARGETDIR="$dest"
Get-ChildItem $dest -Recurse -File |
  ForEach-Object { $_.FullName.Substring($dest.Length + 1) }

yarn test:compliance
```

The extraction lists `PFiles\Lockr\lockr.exe` plus the MSI the administrative
install copies into `TARGETDIR`; no other file is present.
