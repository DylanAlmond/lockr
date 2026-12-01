# Security level

This document states what security level Lockr claims, against what, and how that was measured. It
is written to be read by someone who does not trust the application — a User, an auditor, or a
reviewer deciding whether to install it.

**It is a self-assessment, not a certification.** No third party has assessed Lockr. Every claim
below points at a checklist row, which points at evidence.

Decision record for [#72](https://github.com/DylanAlmond/lockr/issues/72) (parent
[#63](https://github.com/DylanAlmond/lockr/issues/63)).

## 1. Scope

| | |
|---|---|
| **Product** | Lockr 1.3.0, Tauri 2 desktop application |
| **Assessed surface** | The Vue renderer and the renderer↔Rust seam: `invoke`, Tauri configuration, capabilities, and the shipped bundle |
| **Not assessed** | Rust cryptography and vault-format correctness (ADR-0001), the OS, the webview engine, and anything requiring memory forensics |
| **Not present** | No sync, no Device pairing, no network listener, no updater, no deep links |
| **Pinned to** | commit `a41cde1` (full `a41cde1cc794de4ab3cf6f52349a823ad9a90d52`) — a claim is valid only for the commit it names |
| **Method** | OWASP ASVS 5.0 Level 2, client tier, plus a Tauri 2 hardening supplement |

"Level 2" means **all applicable L1 and L2 requirements**, not a subset. That is why the claim is
split into a target and a status.

### Allowed communication

The complete egress allowlist. Production builds make **no outbound HTTP, DNS or TLS request**;
the CSP restricts the renderer to the entries below.

| Destination | When | Purpose |
|---|---|---|
| `ipc: http://ipc.localhost` | always | renderer ↔ Rust core (`invoke`) |
| App protocol, `'self'` | always | bundled scripts, styles, font, bundled SVG |
| `data:` images | always | icon uploads (128 × 128 PNG) |
| `ws://localhost:1420`, `ws://localhost:1421` | **development only** | Vite HMR, allowed by `devCsp` |

No other destination is permitted: `connect-src` is IPC-only, `img-src` is
`'self' data:`, and the `opener`, `fs`, `shell` and `http` plugins are not
installed. The bundle's only external string literals are `http://www.w3.org`
(the SVG namespace) and `https://vuejs.org` (Vue error text); neither is fetched.

## 2. The claim

**Target:** ASVS 5.0 Level 2, client tier, plus the Tauri supplement recorded in
`docs/security/research/audit-baseline.md`.

**Status:** *assessed against L2.* The conformance sweep was re-run against `a41cde1` on 2026-11-28,
with a release-side follow-up on 2026-11-30.
**No ASVS level is claimed** — a compliance claim needs zero open deviations, and residual
deviations remain (T-15 is deferred, plus 6.2.12/7.3.1 and the single-factor choice).

**Remediation status (2026-12-01):** all 30 findings are fixed; every finding in `findings.md` names
its commit and tests. The checklist now stands at **95 rows met, 2 partial, 2 deviated, 6 n/a and 0
unchecked**. The release-side follow-up closed T-09, 13.4.1 and 13.4.2; T-15 is deferred to a later
change because no signing pipeline is part of this branch, and is recorded as a deviation rather than
an unmeasured row. That is a measurement, not a relabelling: the artefacts were inspected and report
`NotSigned`, so the control is *known unmet* (❌), not *unmeasured* (⬜). This does **not** move the
rung: the two partial rows are 6.2.12 (bundled breach-derived dictionary, no full corpus) and 7.3.1
(any command, including a read, refreshes the idle clock), and the two deviated rows are T-15 and the
single-factor choice (6.3.3). The rung moves only when every applicable row is met or n/a and the
residual is genuinely out of scope.

| Rung | Meaning |
|---|---|
| **In assessment** | The sweep is not complete. No level is claimed. |
| **Assessed against L2** | The sweep is complete against a pinned commit; every deviation is enumerated in `findings.md`. Still not a compliance claim. **← Lockr is here** |
| **Compliant within a named profile** | Zero open deviations. Self-assessed. |
| **Independently certified** | A third party has assessed it. Not claimed, not planned. |

The target does not move. The status moves as deviations close or open, and the document is
re-pinned on every release.

## 3. How it was measured

1. **Baseline** — the applicable ASVS 5.0 L1/L2 rows and Tauri controls were extracted, with every
   dropped requirement and its reason recorded (`research/audit-baseline.md`).
2. **Conformance sweep** — each applicable row is marked met, partial, deviated, or N/A-with-reason
   in `audit-checklist.md`.
3. **Adversarial pass** — the threat model's in-scope adversaries are exercised against the renderer,
   and findings are recorded with the citation format in `threat-model.md` §11.
4. **Evidence** — governed by `evidence-standard.md`; automated checks are preferred wherever a
   control can be asserted mechanically, and the suite that implements them is specified in
   `compliance-tests.md`.

## 4. Findings

Across **105 checklist rows at `a41cde1`** (2026-11-28) plus the release follow-up and review fixes:
95 met, 2 partial, 2 deviated, 6 not applicable, 0 unchecked. The release follow-up closed T-09,
13.4.1 and 13.4.2; T-15 is deferred and recorded as deviated. The original sweep against `f3d5c82` was
40 met, 17 partial, 41 deviated, 6 not applicable, 1 unchecked.

The original 41 deviated rows resolved into **29 findings**, in the project's severity scheme, not
CVSS; all are fixed. A 30th finding, F-30 (the user-view A2 exposure), was found in review and is
fixed in the same branch. The severity table below describes that original sweep:

| Severity | Count | Findings |
|---|---|---|
| **P0** — renderer compromise → vault read/write/exfiltration | 1 | F-14 |
| **P1** — secret exposure to a local observer, or vault-derived data leaving the machine | 2 | F-09, F-12 |
| **P2** — hardening gap that raises the likelihood of P0/P1 | 11 | F-01–F-04, F-10, F-11, F-13, F-15, F-18, F-19, F-28 |
| **P3** — hygiene | 15 | F-05–F-08, F-16, F-17, F-20–F-27, F-29 |

The three that matter most:

- **F-14 (P0) — any vault file can be deleted by id.** No ownership check, no unlock requirement, no
  re-authentication; `list_vault_ids` enumerates every vault file on disk. A compromised renderer can
  destroy every User's vault on the machine.
- **F-09 (P1) — vault-controlled icon URLs are fetched with no scheme allowlist.** Merely listing an
  item can send a request to an attacker-chosen host, leaking IP and user agent.
- **F-12 (P1) — no command checks `vault_id ∈ active_user.vault_ids`.** Latent while only one User's
  vaults are unlocked, and a cross-User read path in combination with F-13.

**Post-remediation:** each of these is fixed in `findings.md` with its commit and tests. The severity
table and examples above describe the original `f3d5c82` sweep; the current row status is in
`audit-checklist.md` (see its run header and change log).

### Residual rows at the re-run

These are the rows that are **not** met. The unchecked rows from the `a41cde1` run were closed on
2026-11-30 (T-09, 13.4.1, 13.4.2); T-15 is deferred and recorded as a deviation. The partial and
deviated rows remain recorded, not hidden.

| Row | Status | Why |
|---|---|---|
| T-15 | deviated | **Deferred:** no signing pipeline is part of this branch. The MSI/NSIS are unsigned; a code-signing certificate and a signed build are required (`release-verification.md` §2) |
| 6.2.12 | partial | `zxcvbn` rejects passwords below score 3 and its bundled dictionary is breach-derived, so common/breached passwords are refused offline; it is a static dictionary, not a full corpus. **Owner:** maintainer. **Revisit:** when an optional network path or a bundled offline corpus is acceptable |
| 7.3.1 | partial | Core enforces 15 min idle, but any command refreshes the clock, including a read such as `list_vault_ids` (`ManagerState::list_vault_ids`, `get_unlocked_vaults`); the renderer heartbeat is one path, not the cause, so removing it would not close the gap. A touch after expiry is refused, and the 12 h absolute cap (7.3.2) is the hard bound (`auth-policy.md` §5-6). **Accepted (#96):** narrowing touches would not close it, since writes are equally callable; the unattended case is tracked in #99 |
| 6.3.3 | deviated | Standing deviation: one factor (the master password); the secret key is not independent possession |

**Release artefacts (2026-12-01):** the audit inspected the `829dfd2` row of the append-only build log
in `release-verification.md` §1; both installers are `NotSigned`. That build predates #97 and the
1.3.0 bump, so T-09, 13.4.1 and 13.4.2 are evidenced by the manual launch and payload inspection on
it, not by a build of HEAD. T-15 is deferred: no signing pipeline is part of this branch. See that
log for the per-build sizes and signature.

**Notable absence:** there is no HTML, script, navigation or `postMessage` sink in the renderer. The
audit found no live cross-site-scripting path, which is why the missing CSP is P2 rather than P0.

Full detail, evidence and status per finding: `findings.md`. Per-row status: `audit-checklist.md`.

### 6.3.3 in plain words

Lockr's only factor is the master password. The 32-byte secret key is stored encrypted under that
password, so it adds work to an offline attack but is not independent possession. OS login does not
gate the vault: anyone with the User's open session can read it.

**Consequence:** a stolen master password plus a stolen vault file is sufficient to decrypt the
vault. There is no second factor to stop it.

## 5. What a reader should not infer

- **Not certified.** No external assessor has reviewed this. "Assessed against L2" is a statement
  about method and scope, not a certificate.
- **Not a statement about the OS.** Per-user file permissions, installer signing, and the webview
  engine are assumed, not verified here (threat model AS1–AS5).
- **Not a statement about cryptography.** Use of Argon2id and AES-256-GCM is recorded as a
  configuration fact; no cryptanalysis was performed.
- **Not a statement about memory.** JavaScript strings cannot be zeroized; renderer secrets are
  reachable-limited, not erased. The Rust core's `zeroize` use is separate and real.
- **No network surface today.** Absence of sync, updater and deep links is recorded so a future
  addition cannot inherit a stale claim.

## 6. How to check this document

Each claim cites a checklist row; each row names its evidence, automated where possible. The
checklist is re-runnable: run it against a commit and the diff shows what changed. If a claim here
does not lead to a row, the claim is wrong and should be removed.

## 7. Change log

| Date | Commit | Change |
|---|---|---|
| 2026-11-27 | `f3d5c82` | Document created; target set |
| 2026-11-27 | `f3d5c82` | Conformance sweep complete; status = assessed against L2; 29 findings recorded |
| 2026-11-28 | remediation branches | 28 findings fixed, F-27 accepted for its logging omissions; assessment not re-pinned; checklist re-run is the release task |
| 2026-11-28 | `a41cde1` | Re-ran the checklist against the remediated tree; re-pinned; 89 met / 2 partial / 4 deviated / 6 n/a / 4 unchecked; status remains assessed against L2 |
| 2026-11-28 | `bdea025` | Built unsigned MSI/NSIS installers; both NotSigned; build-side sourcemap/devtools controls verified, launch/payload checks remain |
| 2026-11-30 | `11eaee7` | Release follow-up: T-09, 13.4.1 and 13.4.2 met by a manual launch and payload check; T-15 deferred (no signing pipeline in this branch); 92 met / 2 partial / 4 deviated / 6 n/a / 1 unchecked |
| 2026-11-30 | `76bd962` | Review fixes (#84–#86): T-15 recorded as deviated (a deferred control is not an unmeasured row); F-30 safe user view; three `rust:` verification ids implemented; 92 met / 2 partial / 5 deviated / 6 n/a / 0 unchecked |
| 2026-11-30 | `2d17b7e` | Review follow-ups #87/#88/#90/#92: clipboard evidence matches its tests; four doc corrections; SBOM check compares parsed JSON and CI runs the suites; release build rebuilt at that commit |
| 2026-11-30 | `5cba645` | Review follow-ups #89/#91/#93: no heartbeat revival of an expired session and 7.3.1 partial; `get_user` reads the requested profile; clipboard errors are generic; 91 met / 3 partial / 5 deviated / 6 n/a / 0 unchecked |
| 2026-11-30 | `e1cb9b2` | Review follow-up #94: session clock extracted to `session.rs`; test-only unscoped reads removed from the production build; release build rebuilt at that commit |
| 2026-12-01 | 829dfd2 | Residual review: 3.4.5 met by a runtime `Referrer-Policy`; 16.3.2/16.3.4 met by id-only denial and error-class logging (F-27 fixed); 6.2.12 partial; 94 met / 3 partial / 2 deviated / 6 n/a / 0 unchecked |
| 2026-12-01 | `0116778` | #97: 11.2.2 met by a tagged envelope; pre-tag files open unchanged and upgrade on save; 95 met / 2 partial / 2 deviated / 6 n/a / 0 unchecked |
