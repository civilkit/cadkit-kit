// Builds the stand-alone page that opens FreeCAD files into one static folder: node tools/build_freecad.mjs <out folder> [kernel wasm]
import { spawnSync } from 'node:child_process';
import { copyFileSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url)), out = process.argv[2] ?? root + 'dist-freecad', wasm = process.argv[3] ?? process.env.CK_WASM ?? root + 'apps/cad/public/kernel/ck_wasm.wasm';
rmSync(out, { recursive: true, force: true });
const r = spawnSync(process.execPath, [root + 'node_modules/vite/bin/vite.js', 'build', 'apps/freecad', '--config', 'vite.config.ts', '--base', './', '--outDir', out, '--emptyOutDir'], { cwd: root, stdio: 'inherit' });
if (r.status) process.exit(r.status);
copyFileSync(wasm, out + '/ck_wasm.wasm');
