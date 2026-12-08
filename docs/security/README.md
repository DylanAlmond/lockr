# Security documentation

**Current release: Lockr 1.3.0.**

This directory is the current security documentation. The front door is
[`security-level.md`](security-level.md): it states the claim, the scope, the final checklist totals
and the standing deviations. Every other current document supports a specific control area.

| Document | Purpose |
|---|---|
| [`security-level.md`](security-level.md) | Current claim, scope, status, deviations and release pin |
| [`threat-model.md`](threat-model.md) | Assets, entry points, adversaries, session/ownership model and per-tier requirements |
| [`command-matrix.md`](command-matrix.md) | Command→caller matrix, ACL and per-command validation |
| [`crypto-inventory.md`](crypto-inventory.md) | Keys, algorithms, parameters, storage and envelope choice |
| [`auth-policy.md`](auth-policy.md) | Master-password, login-throttle and session policy |
| [`secret-lifetime.md`](secret-lifetime.md) | Reveal, editor-draft and clipboard lifetime rules |
| [`logging-policy.md`](logging-policy.md) | `auth.log` events, format, location and retention |
| [`supply-chain.md`](supply-chain.md) | SBOM, dependency audit and remediation windows |
| [`input-limits.md`](input-limits.md) | Per-field IPC limits |
| [`upload-spec.md`](upload-spec.md) | Accepted image types, size limit and re-encode contract |
| [`compliance-tests.md`](compliance-tests.md) | Automated checks and manual verification |
| [`evidence-standard.md`](evidence-standard.md) | What counts as evidence and the status vocabulary |
| [`tauri-config-baseline.md`](tauri-config-baseline.md) | Implemented Tauri configuration rationale and manual checks |

## Audit history

The closed **1.2.0 audit record** is archived at
[`../archive/security/1.2.0/`](../archive/security/1.2.0/README.md). It contains the original
findings, the row-by-row checklist and the pre-fix research snapshots. It is evidence for why 1.3.0
looks the way it does; it is **not** current guidance.

## Scope

The current claim is **assessed against ASVS 5.0 Level 2**, not a compliance claim. The standing
deviations (T-15 installer signing, 6.2.12 breached-password lookup and 6.3.3 MFA) and the one
partial row (2.4.1, unthrottled registration/strength meter) are enumerated in
[`security-level.md`](security-level.md) §5.
