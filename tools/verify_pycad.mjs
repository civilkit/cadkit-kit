#!/usr/bin/env node
// 5-gate verification for a Sand3D Python CAD model against the real B-rep kernel:
//   node tools/verify_pycad.mjs <model.py> [--shots out_dir] [--frames 9] [--wasm ck_wasm.wasm]
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const bin = resolve(root, 'node_modules/.bin/vite-node');
const r = spawnSync(
  bin,
  ['--config', resolve(root, 'vite.config.ts'), resolve(root, 'tools/verify_pycad_cli.ts'), '--', ...process.argv.slice(2)],
  {
    stdio: 'inherit',
    cwd: process.cwd(),
    env: { ...process.env, CK_WASM: process.env.CK_WASM ?? resolve(root, 'apps/cad/public/kernel/ck_wasm.wasm') },
  },
);
process.exit(r.status ?? 1);
