import { checks as cspChecks } from './csp.mjs';
import { checks as capabilityChecks } from './capabilities.mjs';
import { checks as sourceChecks } from './source.mjs';
import { checks as bundleChecks } from './bundle.mjs';
import { checks as dependencyChecks } from './deps.mjs';
import { checks as e2eChecks } from './e2e.mjs';
import { checks as supportFloorChecks } from './support-floor.mjs';
import { pendingSuites } from './pending-suites.mjs';

const allChecks = [
  ...cspChecks,
  ...capabilityChecks,
  ...sourceChecks,
  ...bundleChecks,
  ...dependencyChecks,
  ...e2eChecks,
  ...supportFloorChecks
];

const includePending = process.argv.includes('--all');
const active = allChecks.filter((check) => check.status === 'active');
const pending = allChecks.filter((check) => check.status !== 'active');
const toRun = includePending ? allChecks : active;

let failures = 0;

for (const check of toRun) {
  try {
    await check.run();
    console.log(`ok   ${check.id}`);
  } catch (error) {
    failures += 1;
    const suffix = check.finding ? ` (${check.finding})` : '';
    console.error(`FAIL ${check.id}${suffix}: ${error.message}`);
  }
}

if (pending.length > 0) {
  console.log('');
  console.log(`Pending static checks (${pending.length}) — enabled by their group:`);
  for (const check of pending) {
    console.log(`  ${check.finding ?? '—'}  ${check.id.padEnd(32)} ${check.owner ?? ''}`);
  }
}

if (pendingSuites.length > 0) {
  console.log('');
  console.log(`Pending Rust/renderer checks (${pendingSuites.length}) — tracked in compliance-tests.md §9:`);
  for (const check of pendingSuites) {
    console.log(`  ${check.id.padEnd(34)} ${check.owner} — ${check.reason}`);
  }
}

console.log('');
if (failures > 0) {
  console.error(
    `${failures} check(s) failed${includePending ? ' (pending checks were included)' : ''}.`
  );
  process.exitCode = 1;
} else {
  console.log(
    `${toRun.length} check(s) passed${includePending ? ', pending included' : `; ${pending.length} static check(s) pending`}.`
  );
}
