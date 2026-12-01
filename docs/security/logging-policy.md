# Logging policy

What Lockr records, what it deliberately does not, and the consequence.
Decision record for F-27.

## 1. Authentication log

`auth.log` in the app data directory records one line per event:

```text
<timestamp> registered user=<id>
<timestamp> login_success user=<id>
<timestamp> login_failed user=<id>
<timestamp> login_blocked user=<id>
<timestamp> reauth_failed user=<id>
<timestamp> reauth_blocked user=<id>
<timestamp> denied user=<id> vault=<id>
<timestamp> error class=<io|serde|encryption|decryption>
```

- Contains identifiers, event names and error classes only — never a password,
  key, secret, item name, payload or filesystem path.
- Append-only, best-effort: a logging failure never blocks authentication or a
  vault operation.
- The User can read it to see that someone tried their master password or a
  vault they do not own.
- An attempt for an unknown user id returns before decryption and is not
  recorded; only registered-user attempts are counted and logged.

## 2. What is not logged

| Event | Why not |
|---|---|
| Item reads, writes, deletes, moves | No log sink; the vault file is the record |
| IPC payloads | Would risk secret values |
| Telemetry / analytics | None; the app makes no outbound request |

Authorisation denials and unexpected errors **are** logged, as ids and classes
only (`denied`, `error class=`). The detail that would make a denial or error
useful to an attacker — the path, the identifier in the error, the payload —
stays out of the log.

## 3. Consequences

- **Forensics cover authentication, denials and error classes.** If a vault is
  tampered with on disk, the app records the resulting parse/decrypt failure but
  not who caused it or which item was touched.
- **The log is local and unencrypted.** It contains user ids, vault ids and
  timestamps, which are T2 metadata; it must not be added to a backup or sync
  path without review.

These are accepted for a local-first, single-user-at-a-time desktop app. If a
sync, updater or multi-user feature lands, this decision must be revisited.

## 4. Retention

The file grows with authentication events and is not rotated. It is small
(hundreds of bytes per event) and lives with the profiles; deleting it resets
the visible record and is outside the app's control.
