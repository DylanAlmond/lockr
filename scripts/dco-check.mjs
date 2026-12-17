import { execFileSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const scriptDir = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(scriptDir, '..');
const CATALOGUE_PREFIX = 'src/i18n/locales/';

function git(root, args) {
  return execFileSync('git', args, {
    cwd: root,
    encoding: 'utf8',
    stdio: 'pipe'
  });
}

function gitErrorText(error) {
  const stderr = typeof error?.stderr === 'string' ? error.stderr.trim() : '';
  const stdout = typeof error?.stdout === 'string' ? error.stdout.trim() : '';
  return stderr || stdout || error?.message || String(error);
}

/** A valid DCO trailer is a `Signed-off-by: Name <email>` line in the message. */
export function hasSignedOffBy(message) {
  if (typeof message !== 'string') return false;
  return message
    .split(/\r?\n/)
    .some((line) => /^Signed-off-by:\s+(.+?)\s+<[^<>\s]+@[^<>\s]+>\s*$/i.test(line.trim()));
}

function isCataloguePath(path) {
  const normalised = path.replace(/\\/g, '/');
  return normalised.startsWith(CATALOGUE_PREFIX);
}

function changedFiles(root, base, head) {
  const output = git(root, ['diff', '--name-only', `${base}...${head}`]);
  return output
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
}

function commitsInRange(root, base, head) {
  const output = git(root, ['rev-list', '--reverse', `${base}..${head}`]);
  const shas = output
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  return shas.map((sha) => {
    const body = git(root, ['show', '-s', '--format=%B', sha]);
    const subject = body.split(/\r?\n/).find((line) => line.trim().length > 0)?.trim() ?? '';
    return { sha, subject, body };
  });
}

/**
 * Check DCO Signed-off-by trailers on commits in base..head when the range
 * touches src/i18n/locales/**. With no base ref (local run), skip gracefully.
 */
export function checkDco({ root = repoRoot, base, head = 'HEAD' } = {}) {
  const failures = [];
  const notes = [];

  if (!base) {
    notes.push(
      'no base ref provided; pass --base <ref> (for example --base origin/main) to check DCO sign-off'
    );
    return { failures, notes, skipped: true };
  }

  try {
    const files = changedFiles(root, base, head);
    if (!files.some(isCataloguePath)) {
      notes.push('no commits touch src/i18n/locales/**; DCO check skipped');
      return { failures, notes, skipped: true };
    }

    const commits = commitsInRange(root, base, head);
    if (commits.length === 0) {
      notes.push('no commits in range; DCO check skipped');
      return { failures, notes, skipped: true };
    }

    const missing = commits.filter((commit) => !hasSignedOffBy(commit.body));
    for (const commit of missing) {
      failures.push(
        `commit ${commit.sha.slice(0, 12)}${commit.subject ? ` (${commit.subject})` : ''} is missing a Signed-off-by trailer`
      );
    }
    if (missing.length === 0) {
      notes.push(
        `DCO sign-off present on ${commits.length} commit(s) touching catalogue files`
      );
    }
    return { failures, notes, skipped: false };
  } catch (error) {
    failures.push(`could not run git DCO check: ${gitErrorText(error)}`);
    return { failures, notes, skipped: false };
  }
}

const USAGE =
  'Usage: node scripts/dco-check.mjs [--base <ref>] [--head <ref>] [--root <repo-root>]';

function parseArgs(argv) {
  const options = { root: repoRoot, base: undefined, head: 'HEAD', help: false };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--base') {
      if (!argv[index + 1]) throw new Error('--base requires a commit ref');
      options.base = argv[++index];
    } else if (arg.startsWith('--base=')) {
      options.base = arg.slice('--base='.length);
    } else if (arg === '--head') {
      if (!argv[index + 1]) throw new Error('--head requires a commit ref');
      options.head = argv[++index];
    } else if (arg.startsWith('--head=')) {
      options.head = arg.slice('--head='.length);
    } else if (arg === '--root') {
      if (!argv[index + 1]) throw new Error('--root requires a directory');
      options.root = resolve(argv[++index]);
    } else if (arg.startsWith('--root=')) {
      options.root = resolve(arg.slice('--root='.length));
    } else if (arg === '--help' || arg === '-h') {
      options.help = true;
    } else {
      throw new Error(`unknown argument ${arg}`);
    }
  }
  return options;
}

function isDirectRun() {
  if (!process.argv[1]) return false;
  return pathToFileURL(resolve(process.argv[1])).href === import.meta.url;
}

if (isDirectRun()) {
  try {
    const options = parseArgs(process.argv.slice(2));
    if (options.help) {
      console.log(USAGE);
    } else {
      const { failures, notes, skipped } = checkDco(options);
      for (const note of notes) {
        console.log(`dco-check: note: ${note}`);
      }
      if (failures.length > 0) {
        for (const failure of failures) {
          console.error(`dco-check: FAIL: ${failure}`);
        }
        process.exitCode = 1;
      } else if (!skipped) {
        console.log('dco-check: ok');
      }
    }
  } catch (error) {
    console.error(`dco-check: error: ${error.message}`);
    console.error(USAGE);
    process.exitCode = 1;
  }
}
