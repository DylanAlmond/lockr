/**
 * Rust and renderer checks that are not implemented yet. Each entry names the
 * group that enables it. The static runner prints this list so the gap is
 * visible, not hidden.
 */
export const pendingSuites = [
  { id: 'rust:secret-kind', owner: 'G1', reason: 'vault secret access' },
  { id: 'rust:ownership', owner: 'G1', reason: 'after F-12' },
  { id: 'rust:update-allowlist', owner: 'G1', reason: 'command surface' },
  { id: 'rust:uuid-traversal', owner: 'G1', reason: 'id boundary' },
  { id: 'rust:profile-switch-lock', owner: 'G4', reason: 'after F-13' },
  { id: 'rust:session-termination', owner: 'G4', reason: 'session lifecycle' },
  { id: 'rust:password-policy', owner: 'G5', reason: 'after F-18' },
  { id: 'rust:login-rate-limit', owner: 'G5', reason: 'after F-15' },
  { id: 'rust:command-bounds', owner: 'G7', reason: 'after F-17' },
  { id: 'rust:atomic-write', owner: 'G8', reason: 'after F-28' },
  { id: 'rust:error-messages', owner: 'G8', reason: 'after F-29' },
  { id: 'rust:auth-logging', owner: 'G9', reason: 'after F-27' },
  { id: 'renderer:upload-rasterisation', owner: 'G3', reason: 'image pipeline' },
  { id: 'renderer:icon-scheme', owner: 'G3', reason: 'after F-09' },
  { id: 'renderer:idle-lock', owner: 'G4', reason: 'after F-19' },
  { id: 'renderer:reveal-timeout', owner: 'G6', reason: 'after F-10' },
  { id: 'renderer:clipboard-expiry', owner: 'G6', reason: 'after F-11' },
  { id: 'renderer:never-hold', owner: 'G6', reason: 'after the reveal path exists' }
];
