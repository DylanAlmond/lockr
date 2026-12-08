# Logging policy

The local security log: what it records, where it lives, how it is bounded, who can read it,
and what it deliberately omits. Decision record for
[#111](https://github.com/DylanAlmond/lockr/issues/111) (parent
[#101](https://github.com/DylanAlmond/lockr/issues/101)); closes F-27 in `../archive/security/1.2.0/findings.md`. The log
discharges ASVS 16.1.1, 16.3.1, 16.3.2 and 16.3.4, and re-evidences 16.2.5 (already met; its old
note was that no sink existed at all).

The rule in one line: **ids and classes only, fail open on writing, fail closed on the decision.**

## 1. Purpose and scope

Lockr is local-first: there is no telemetry, no crash reporting and no network call. Without a
local record, a User cannot see that someone tried their master password, and an assessor cannot
see that an ownership check refused a command or that a write failed. `auth.log` is that record.

It is deliberately **not** an audit system in the compliance sense: it is not tamper-evident, not
off-host and not centralised. §7 states the limits.

## 2. Event inventory

| `event` | Fields | Written when | ASVS row |
|---|---|---|---|
| `login_success` | `user` | A master-password verification succeeded and the session was adopted | 16.3.1 |
| `login_failure` | `user` | A verification failed, an oversize candidate was rejected, or a well-formed id does not name a profile. A malformed id is rejected before it can be treated as an attempt and is never written | 16.3.1 |
| `login_lockout` | `retry_after_secs` | The installation-wide throttle triggered a lockout or refused an attempt during one | 16.3.1 |
| `denied` | `user`, `vault` | An ownership check refused a vault- or item-scoped command | 16.3.2 |
| `error` | `class` | An unexpected error class or a failed security control (see below) | 16.3.4 |

`error` classes:

| Class | Source |
|---|---|
| `io_error` | A filesystem operation failed (profile read/write, vault I/O) |
| `serialization_error` | Stored JSON could not be parsed or produced |
| `encryption_failed` | Encryption failed |
| `decryption_failed` | Decryption failed |
| `flush` | The best-effort flush during a session teardown failed; the teardown still completed |
| `profile_parse` | The pre-login profile picker skipped a corrupt profile file |

The fifth-failure path writes both `login_failure` and `login_lockout`: the verification genuinely
failed, and the lockout it caused is a separate fact. An attempt refused by an already-active lock
writes `login_lockout` only, because the verifier never ran.

`login_success` is written only after the session clock starts, so a login that fails after password
verification - for example while re-reading the profile or building the unlocked-vault list -
records the failure class instead of a false success.

Registration is profile creation, not authentication: a successful registration does not write
`login_success`, and a policy/bounds rejection is a client error, not an `error` class.

## 3. Format

One event per line, one line per write:

```
<timestamp> event=<name> [<field>=<value> ...]
```

- Timestamp: RFC 3339 UTC to the second, e.g. `2026-12-07T14:33:00Z`.
- Fields are space-separated `key=value` pairs with no quoting. UUIDs and class names contain no
  spaces, so a reader can split the line and never needs a parser.
- `user=none` appears only if a denial was recorded without an active session, which the session
  boundary should make impossible; it is a visible defect rather than a crash.

Examples:

```
2026-12-07T14:33:00Z event=login_success user=6f1c5f1e-5a63-4f4e-9a0b-7c2d3e4f5a6b
2026-12-07T14:34:12Z event=login_failure user=6f1c5f1e-5a63-4f4e-9a0b-7c2d3e4f5a6b
2026-12-07T14:39:12Z event=login_lockout retry_after_secs=300
2026-12-07T14:40:00Z event=denied user=6f1c5f1e-5a63-4f4e-9a0b-7c2d3e4f5a6b vault=1d2e3f4a-5b6c-4d7e-8f9a-0b1c2d3e4f5a
2026-12-07T14:41:00Z event=error class=io_error
```

There is no severity level, no module name, no thread id and no message body. Those add detail a
local reader does not need and increase the chance that content leaks into the log.

## 4. Storage and access

| | |
|---|---|
| Location | The Tauri app data directory, beside the profile files and `vaults/`: `auth.log`. On Windows that is `%APPDATA%\com.karkand.lockr\`; on Linux `~/.local/share/com.karkand.lockr/`; on macOS `~/Library/Application Support/com.karkand.lockr/` |
| Writer | The Rust core only (`src-tauri/src/logging.rs`). The renderer never opens, reads or writes it, and no command exposes it |
| Reader | The current OS user. The file is created with mode `0600` on Unix; on Windows it inherits the per-user app data directory ACL. There is no in-app viewer: open the file with the OS tools |
| Format | Plain UTF-8 text, §3. No compression, no encoding, no database |
| Network | None. The log is never shipped, uploaded or included in telemetry |

## 5. Rotation and retention

- One live file, `auth.log`, is rotated to `auth.log.1` when it reaches **1 MiB**.
- A rotation replaces the previous `auth.log.1`; at most **two** files are retained (one live, one
  previous), so the on-disk bound is approximately 2 MiB.
- There is no time-based retention and no automatic expiry: the User may delete either file at any
  time. Deleting the log is not a security event the app can record (see §7).
- Rotation is best effort. If the rename fails, the event is still appended to the live file and
  the file can exceed the bound until the next successful rotation. An event is never dropped
  because rotation failed.

## 6. What is deliberately not logged

- The master password, any candidate password, the secret key, decrypted item content, secret
  field values or clipboard content.
- Item or vault names, usernames, notes, URLs, tags, icons or profile names. Ids identify the
  profile and vault; names are user content and add no security value.
- Filesystem paths, OS error text, serde line/column detail, stack traces or debug output. The
  `error` class names the failure kind; the detail stays in `Debug`/`source()` (F-29).
- IP addresses, user agents or any network metadata. There is no network call to observe.
- Per-command success noise, item reads and writes, search queries or UI navigation. Item-operation
  logging is explicitly out of scope for this control.
- Renderer console output. `static:source-logs` keeps the renderer's `console.*` call sites on a
  short allowlist; the Rust security log is a separate sink.

The event type in `logging.rs` makes most of this structural: its fields are `UserId`, `VaultId`,
a retry duration and a `&'static str` class. There is no field that can carry free text or a
secret value.

## 7. Failure semantics and non-claims

**Fail open on logging.** `SecurityLog::record` returns nothing and swallows every filesystem
error. A full disk, an unwritable directory, a permissions change or a rename failure must never
block a login, refuse a vault operation or change an authorisation result. Tests prove that an
unwritable sink still returns the same authentication outcomes.

**Fail closed on the decision.** The controls themselves are unchanged: a wrong password still
fails, an expired session still tears down, and a foreign vault is still refused. The log reports
those outcomes; it does not decide them.

What this log does **not** claim:

- It is not tamper-evident. A local attacker with write access to the app data directory can edit,
  truncate or delete `auth.log`. That attacker already has the encrypted vault file and can attack
  it offline; the log defends the interactive path and gives the User visibility, not a durable
  forensic record.
- It is not off-host and has no central retention. If the machine is lost, the log is lost with it.
- The timestamp is not a trust anchor. It is the local wall clock and can move backwards or
  forwards; it orders events for a reader, and no security decision depends on it.
- It does not guarantee an entry under a hard kill or power loss between the event and the write.
- It does not make the log a place to recover data: there are no payloads to recover.
- It does not resist a flood. A renderer can issue failed logins for random profile ids and fill
  the current file; rotation bounds the two files at roughly 2 MiB and the writes are fail-open, so
  this is a visibility nuisance, not a way to change a security decision.

## 8. How it is verified

- `rust:auth-logging` (`src-tauri/tests/compliance_auth.rs`): every event writes exactly one line
  with the documented fields, the file rotates at the bound and retains one previous generation,
  and an unwritable sink is swallowed. `error::tests` pins that only control-failure classes are
  audited.
- In-module command tests in `src-tauri/src/commands.rs`: a successful and a failed login, the
  fifth-failure lockout and a refused attempt during it, a foreign-vault read and a foreign-item
  access, an injected I/O error class, a corrupt profile class, and a broken sink that changes no
  authentication outcome. The tests read `auth.log` and assert the lines; they never inspect the
  module's internals.
- `static:source-logs` stays green: the renderer's `console.*` allowlist is unchanged.
- `cargo test`.

**Run status (G12, 2026-12-08):** the desktop build was run by the driving dev: a wrong master
password once, then the correct one, and `auth.log` was inspected. It contained one
`login_failure user=<id>` and one `login_success user=<id>`, with neither password present. The
command-body tests exercise the same path through `login_user_impl` against a real file; the desktop
run covers the Tauri IPC hop and a live session. Recorded in `compliance-tests.md` §6.
