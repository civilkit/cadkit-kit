// Is this kernel wasm built from the sources in that kernel checkout? Used by tools/remote_vitest.sh so that kit tests never run against another kernel.
//   node tools/wasm_check.mjs KERNEL_DIR ck_wasm.wasm    (exit 0: yes; exit 1: no, with the reason)
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { basename, dirname } from 'node:path';
import { pathToFileURL } from 'node:url';

/** what goes into the wasm: crate tests are left out */
const SOURCES = ['Cargo.toml', 'Cargo.lock', '.cargo', 'vendor', 'crates', ':(exclude)crates/*/tests/**'];

/** the build id the wasm reports (`ck <revision>`), without the `ck ` */
export async function commitOf(bytes) {
  const module = await WebAssembly.compile(bytes), imports = {};
  for (const i of WebAssembly.Module.imports(module)) (imports[i.module] ??= {})[i.name] = i.kind === 'function' ? () => 0 : undefined;
  const x = (await WebAssembly.instantiate(module, imports)).exports;
  return new TextDecoder().decode(new Uint8Array(x.memory.buffer, x.ck_commit() >>> 0, x.ck_commit_len() >>> 0)).replace(/^ck /, '');
}

export async function checkWasm(kernel, wasm) {
  const git = (...args) => execFileSync('git', ['-C', kernel, ...args], { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
  const no = (why) => ({ ok: false, why });
  let id;
  try { id = await commitOf(readFileSync(wasm)); } catch { return no(`${wasm} is not a kernel wasm`); }
  // the full gate builds without a revision; its release folders are named <date>-<time>-<commit>
  if (id === 'unknown') id = /-([0-9a-f]{7,40})$/.exec(basename(dirname(wasm)))?.[1];
  if (!id) return no(`${wasm} does not say which commit it was built from`);
  if (!/^[0-9a-f]{7,40}$/.test(id)) return no(`${wasm} was built from uncommitted changes (${id})`);
  let commit;
  try { commit = git('rev-parse', '--verify', `${id}^{commit}`); } catch { return no(`${wasm} was built from ${id.slice(0, 10)}, which ${kernel} does not have`); }
  const moved = [...git('diff', '--name-only', commit, '--', ...SOURCES).split('\n'), ...git('ls-files', '--others', '--exclude-standard', '--', ...SOURCES).split('\n')].filter(Boolean);
  if (moved.length) return no(`${wasm} was built from ${commit.slice(0, 10)}; since then ${moved.length} source file(s) differ in ${kernel}, e.g. ${moved.slice(0, 3).join(', ')}`);
  return { ok: true, commit };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const [kernel, wasm] = process.argv.slice(2);
  const r = await checkWasm(kernel, wasm);
  if (r.ok) console.log(`wasm: built from kernel ${r.commit.slice(0, 10)}, matches the checkout`);
  else console.error(`wasm refused: ${r.why}`);
  process.exitCode = r.ok ? 0 : 1;
}
