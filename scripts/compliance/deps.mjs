import { execSync } from 'node:child_process';
import { readText, root, assert, makeCheck } from './lib.mjs';

export const checks = [
  makeCheck({
    id: 'static:deps-audit',
    finding: 'F-25',
    owner: 'G10',
    status: 'pending',
    run() {
      try {
        execSync('yarn npm audit --severity high', {
          cwd: root,
          stdio: 'pipe',
          encoding: 'utf8'
        });
      } catch (error) {
        const output = `${error.stdout ?? ''}${error.stderr ?? ''}`.trim();
        throw new Error(
          `dependency audit reported high/critical advisories${output ? `:\n${output}` : ''}`
        );
      }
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
