# Lockr 1.2.0 audit record (archived)

This directory is the **closed 1.2.0 audit record**. It is retained as evidence for the remediation
that shipped in 1.3.0. It is **not current security guidance**.

Current documentation: [`../../../security/README.md`](../../../security/README.md).

| File | Contents |
|---|---|
| [`findings.md`](findings.md) | The 30 findings, their evidence and the commit that closed each |
| [`audit-checklist.md`](audit-checklist.md) | The 106-row instrument and the final run totals |
| [`research/`](research/) | The 1.2.0 baseline, bundle/dependency, injection-sink, IPC and opener snapshots |

The audit was performed against the 1.2.0 tree. The 1.3.0 release contains the fixes; security code
did not change after `15ccb22` and the only later application change is the 1.3.0 version bump.

Bare references to current controls (`security-level.md`, `threat-model.md`, `auth-policy.md`,
`secret-lifetime.md`, `logging-policy.md`, `supply-chain.md`, `input-limits.md`, `upload-spec.md`,
`compliance-tests.md`, `evidence-standard.md`, `command-matrix.md`, `crypto-inventory.md`,
`tauri-config-baseline.md`) resolve to `docs/security/`. `findings.md` and `audit-checklist.md` are
in this archive.
