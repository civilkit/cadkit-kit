// Bundles the node entry to one file: node packages/live-pull/bundle.mjs <out.mjs>
import { build } from 'esbuild';
import { renameSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const out = process.argv[2];
await build({ entryPoints: [fileURLToPath(new URL('./src/api.ts', import.meta.url))], bundle: true, platform: 'node', format: 'esm', outfile: out + '.tmp', logLevel: 'warning' });
renameSync(out + '.tmp', out);
