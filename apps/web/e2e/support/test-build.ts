import { execFileSync } from 'node:child_process';
import path from 'node:path';

/**
 * Playwright global setup: the Studio specs drive test hooks (a simulated player-load failure, the
 * S3 benchmark bridge) that exist only in a build made with NEXT_PUBLIC_MUSICHUB_TEST_HOOKS=1
 * (root `pnpm test:e2e`, the CI e2e job). Against a production build those specs would fail for a
 * misleading reason, so the run stops here with the instruction instead.
 */
export default function globalSetup(): void {
  execFileSync(
    process.execPath,
    [path.resolve(import.meta.dirname, '../../scripts/check-test-hooks.mjs'), 'present'],
    {
      cwd: path.resolve(import.meta.dirname, '../..'),
      stdio: 'inherit',
    },
  );
}
