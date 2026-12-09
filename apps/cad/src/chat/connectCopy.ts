// The texts the Chat tab hands to the user to paste: the one-time install, the entry that tells an agent where the service is, and the
// everyday line. Pure functions of the page origin, so they are tested without the page.
//
// The MCP registration lines for Claude Code and Codex follow docs/mcp.md and packages/mcp/examples; nobody has run them through those
// agents for this panel, so they are marked "unverified" in docs/agent-chat.md.
import type { Agent } from './connectModel';

export const REPO = 'https://github.com/civilkit/cadkit-kit';
export const REPO_KERNEL = 'https://github.com/civilkit/cadkit-kernel';
export const WASM_URL = 'https://civilkit.io/cad/kernel/ck_wasm.wasm';
const BIN = '~/civilkit-cad/kit/packages/mcp/bin/ck-mcp.mjs';
const ABS = '/ABSOLUTE/PATH/TO/civilkit-cad';

/** A page on this computer is allowed by the service without being listed; any other origin has to be named with --allow-origin. */
export const isLocalOrigin = (origin: string): boolean => /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(origin) || !origin.startsWith('http');
const originArgs = (origin: string): string => (isLocalOrigin(origin) ? '' : ` --allow-origin ${origin}`);
const pairArgs = (origin: string): string => `--pair${originArgs(origin)}`;

/** One line that gets the source, builds it and starts the local service (for a terminal). The kit expects the kernel repository beside it. */
export function setupCommand(origin: string): string {
  return `mkdir -p ~/civilkit-cad && cd ~/civilkit-cad && git clone ${REPO} kit && git clone ${REPO_KERNEL} kernel && (cd kit && npm install) && (cd kernel/packages && npm install && npm run build) && curl -fLo ck_wasm.wasm ${WASM_URL} && CK_WASM=$PWD/ck_wasm.wasm node kit/packages/mcp/bin/ck-mcp.mjs ${pairArgs(origin)}`;
}

/** The same thing as a request to paste to an agent (Claude Code, Codex...). Prose wraps at spaces only, and every address sits on a line of its own so it never breaks. */
export function setupPrompt(origin: string): string {
  return [
    'Set up the CivilKit CAD local service in ~/civilkit-cad.',
    'Clone this to ~/civilkit-cad/kit:', REPO,
    'and this to ~/civilkit-cad/kernel (git pull if they already exist):', REPO_KERNEL,
    'Run npm install in kit, and npm install then npm run build in kernel/packages.',
    'Download this to ~/civilkit-cad/ck_wasm.wasm:', WASM_URL,
    `Then run CK_WASM=$HOME/civilkit-cad/ck_wasm.wasm node ${BIN} ${pairArgs(origin)}`,
    'and show me the pairing code it prints. Leave it running.',
  ].join('\n');
}

/** What to say to a connected agent, every time. */
export const PAIR_PHRASE = 'Pair with CivilKit CAD.';

/** The command that starts the service and prints a pairing code (the terminal route; also the answer to a refused page). */
export function startCommand(origin: string): string { return `node ${BIN} ${pairArgs(origin)}`; }
/** The two lines for a service that is already running without this page's address: the flag only counts when the command starts the service. */
export function restartCommand(origin: string): string { return `node ${BIN} --stop\nnode ${BIN} ${pairArgs(origin)}`; }

/** The entry that tells an agent where the service is, so it can start it and get pairing codes by itself. UNVERIFIED for Claude Code and Codex. */
export function mcpEntry(agent: Agent, origin: string): { title: string; text: string } {
  const flag = originArgs(origin).trim();
  switch (agent) {
    case 'claude':
      return { title: 'claude mcp add', text: `claude mcp add ck-cad -e CK_WASM=$HOME/civilkit-cad/ck_wasm.wasm -e CK_REBUILD=$HOME/civilkit-cad/kernel -- node $HOME/civilkit-cad/kit/packages/mcp/bin/ck-mcp.mjs${flag ? ' ' + flag : ''}` };
    case 'codex':
      return { title: '~/.codex/config.toml', text: ['[mcp_servers.ck-cad]', 'command = "node"', `args = ["${ABS}/kit/packages/mcp/bin/ck-mcp.mjs"${flag ? `, "--allow-origin", "${origin}"` : ''}]`, `env = { CK_WASM = "${ABS}/ck_wasm.wasm", CK_REBUILD = "${ABS}/kernel" }`].join('\n') };
    default:
      return { title: 'mcpServers (JSON)', text: JSON.stringify({ mcpServers: { 'ck-cad': { command: 'node', args: [`${ABS}/kit/packages/mcp/bin/ck-mcp.mjs`, ...(flag ? ['--allow-origin', origin] : [])], env: { CK_WASM: `${ABS}/ck_wasm.wasm`, CK_REBUILD: `${ABS}/kernel` } } } }, null, 2) };
  }
}

/** One step per line for reading: only the `&&` outside parentheses breaks, and the text still runs as pasted. */
export function oneStepPerLine(cmd: string): string {
  let depth = 0; let out = '';
  for (let i = 0; i < cmd.length; i++) {
    const c = cmd[i]!;
    if (c === '(') depth++; else if (c === ')') depth--;
    if (depth === 0 && cmd.startsWith(' && ', i)) { out += ' &&\n'; i += 3; } else out += c;
  }
  return out;
}
