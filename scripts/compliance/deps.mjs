import { execFileSync, execSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readJson, readText, root, assert, makeCheck } from './lib.mjs';

const SUPPLY_CHAIN_DOC = 'docs/security/supply-chain.md';

function generateSbom() {
  const directory = mkdtempSync(join(tmpdir(), 'lockr-sbom-'));
  const output = join(directory, 'sbom.json');

  try {
    execFileSync(process.execPath, ['scripts/sbom.mjs', '--output', output], {
      cwd: root,
      stdio: 'pipe',
      encoding: 'utf8'
    });
    return JSON.parse(readFileSync(output, 'utf8'));
  } catch (error) {
    const outputText = `${error.stdout ?? ''}${error.stderr ?? ''}`.trim();
    throw new Error(
      `could not generate the SBOM${outputText ? `:\n${outputText}` : `: ${error.message}`}`
    );
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

export const checks = [
  makeCheck({
    id: 'static:deps-audit',
    finding: 'F-25',
    owner: 'G10',
    run() {
      try {
        execSync('yarn npm audit', {
          cwd: root,
          stdio: 'pipe',
          encoding: 'utf8'
        });
      } catch (error) {
        const output = `${error.stdout ?? ''}${error.stderr ?? ''}`.trim();
        throw new Error(`dependency audit reported advisories${output ? `:\n${output}` : ''}`);
      }

      const packageJson = readJson('package.json');
      assert(
        packageJson.scripts?.['audit'] === 'yarn npm audit',
        'package.json does not expose the direct npm audit as `yarn audit`'
      );
      assert(
        packageJson.scripts?.['audit:all'] === 'yarn npm audit --recursive --all',
        'package.json does not expose the full-graph npm audit as `yarn audit:all`'
      );
      assert(
        packageJson.scripts?.['audit:rust'] === 'cargo audit --file src-tauri/Cargo.lock',
        'package.json does not expose the Rust audit as `yarn audit:rust`'
      );

      const workflow = readText('.github/workflows/compliance.yml');
      assert(
        /yarn audit:rust/.test(workflow),
        'the compliance workflow does not run the Rust dependency audit'
      );

      const policy = readText(SUPPLY_CHAIN_DOC);
      for (const window of ['7 days', '30 days', '90 days']) {
        assert(
          policy.includes(window),
          `${SUPPLY_CHAIN_DOC} does not state the ${window} remediation window`
        );
      }
    }
  }),

  makeCheck({
    id: 'static:deps-inventory',
    finding: 'F-24',
    owner: 'G10',
    run() {
      const bom = generateSbom();
      assert(bom.bomFormat === 'CycloneDX', `SBOM bomFormat is ${bom.bomFormat}, not CycloneDX`);
      assert(bom.specVersion === '1.5', `SBOM specVersion is ${bom.specVersion}, not 1.5`);
      assert(
        bom.metadata?.component?.name === 'lockr',
        'SBOM metadata.component does not name the lockr application'
      );
      const tauriConfig = readJson('src-tauri/tauri.conf.json');
      assert(
        bom.metadata?.component?.version === tauriConfig.version,
        `SBOM version is ${bom.metadata?.component?.version}, not the Tauri app version ${tauriConfig.version}`
      );
      assert(
        Array.isArray(bom.components) && bom.components.length >= 700,
        `SBOM has ${bom.components?.length ?? 0} component(s); expected at least 700`
      );

      const purls = new Set();
      for (const component of bom.components) {
        assert(
          component.name && component.version && component.purl,
          `SBOM component is incomplete: ${JSON.stringify(component)}`
        );
        assert(!purls.has(component.purl), `SBOM has a duplicate purl: ${component.purl}`);
        purls.add(component.purl);
      }

      for (const expected of ['pkg:npm/vite@', 'pkg:cargo/argon2@', 'pkg:cargo/aes-gcm@']) {
        assert(
          [...purls].some((purl) => purl.startsWith(expected)),
          `SBOM is missing a component for ${expected}`
        );
      }

      const packageJson = readJson('package.json');
      assert(
        packageJson.scripts?.sbom === 'node scripts/sbom.mjs',
        'package.json does not expose the SBOM generator as `yarn sbom`'
      );

      const gitignore = readText('.gitignore');
      for (const ignored of ['docs/security/sbom.json', '*.cdx.json']) {
        assert(
          gitignore.split(/\r?\n/).includes(ignored),
          `.gitignore does not ignore the generated SBOM path ${ignored}`
        );
      }

      const workflow = readText('.github/workflows/compliance.yml');
      assert(/yarn sbom/.test(workflow), 'the compliance workflow does not generate the SBOM');
      assert(/upload-artifact/.test(workflow), 'the compliance workflow does not upload the SBOM');

      const publishWorkflow = readText('.github/workflows/publish.yml');
      assert(
        /gh release upload/.test(publishWorkflow),
        'the publish workflow does not attach the SBOM to the release'
      );
      assert(
        publishWorkflow.includes('src-tauri/tauri.conf.json'),
        'the publish workflow does not derive the release tag from the Tauri app version'
      );

      const policy = readText(SUPPLY_CHAIN_DOC);
      assert(
        policy.includes('docs/security/sbom.json'),
        `${SUPPLY_CHAIN_DOC} does not name the generated SBOM location`
      );
    }
  }),

  makeCheck({
    id: 'static:deps-crypto',
    owner: 'G2',
    run() {
      const lock = readText('src-tauri/Cargo.lock');
      assert(/name = "argon2"/.test(lock), 'Cargo.lock does not resolve argon2');
      assert(/name = "aes-gcm"/.test(lock), 'Cargo.lock does not resolve aes-gcm');
    }
  }),

  makeCheck({
    id: 'static:command-validation',
    owner: 'G7',
    run() {
      const source = readText('src-tauri/src/commands.rs');
      const blocks = source.split('#[tauri::command]').slice(1);
      assert(blocks.length > 0, 'no #[tauri::command] blocks found in commands.rs');

      const offenders = blocks.filter((block) => {
        const signature = block.slice(0, block.indexOf('{'));
        return signature.includes('serde_json::Value');
      });

      assert(
        offenders.length === 0,
        `${offenders.length} command signature(s) accept serde_json::Value`
      );
    }
  })
];
