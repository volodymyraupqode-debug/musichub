import { execFileSync } from 'node:child_process';
import path from 'node:path';

/**
 * Global setup of the real-browser RC harness: the checklist requires a production build, so the
 * run stops unless the Studio test hooks are absent from `.next` (`scripts/check-test-hooks.mjs`).
 */
export default function productionBuild(): void {
  execFileSync(
    process.execPath,
    [path.resolve(import.meta.dirname, '../../scripts/check-test-hooks.mjs'), 'absent'],
    { cwd: path.resolve(import.meta.dirname, '../..'), stdio: 'inherit' },
  );
}
