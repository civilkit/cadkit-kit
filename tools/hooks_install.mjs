// npm's `prepare` script: point this clone at the committed .githooks directory so the pre-commit and
// pre-push checks (i18n, source-size budget) run without a manual `npm run hooks:install`. Silent
// no-op outside a git checkout (the build machine syncs a plain copy of the tree).
import { execFileSync } from 'node:child_process';
try { execFileSync('git', ['config', 'core.hooksPath', '.githooks'], { stdio: 'ignore' }); } catch { /* not a git checkout */ }
