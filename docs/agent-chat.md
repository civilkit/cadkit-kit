# In-app chat (Claude Code provider)

Issue #15. A panel in the app where the user types a change and an assistant edits the open part. It runs the user's own Claude Code (the `claude` command-line program, signed in with their plan) through the local service. The page holds no API key and no account; there is no server of ours.

## Parts

```
ChatPanel (page) -- POST /bridge/chat, NDJSON back --> daemon -- spawn --> claude -p ... --mcp-config --> ck-mcp shim --> daemon /rpc
                                                                                                           app_* tools --> bridge --> the page's handlers
```

* Page: `apps/cad/src/chat/` (`types.ts` the provider interface, `claudeCode.ts` the provider, `chatSession.ts` messages/Stop/model/context, `ChatPanel.tsx`). Strings in `apps/cad/src/locales/chat.ts`.
* Daemon: `packages/mcp/src/chat.ts` (the process and the event mapping), the route in `packages/mcp/src/daemon.ts`.
* Tools: the `app_status`, `app_state`, `app_selection`, `app_screenshot`, `app_run_script`, `app_edit`, `app_batch`, `app_undo`, `app_redo` tools of `docs/agent-bridge.md`, the read-only measuring tools `app_bodies`, `app_measure`, `app_clearance`, `app_interference`, `app_thickness`, `app_draft`, `app_dfm` (CHAT_TOOLS in `packages/mcp/src/chat.ts`; the same permission as `app_state`), plus the read-only `docs` and `list_methods`. The page executes them through the same handler as a linked agent, so the edit permission box (Settings, Agent link; shown in the panel too) gates `app_run_script`, `app_edit`, `app_batch` edits, `app_undo` and `app_redo` exactly as before (`app_run_script` adds features; `app_edit` changes or removes existing ones, so the end-of-turn card can list Changed with old and new values) (the measuring tools only read), and every edit is one undo step with a notice.

## Auth and what the route can do

`POST /bridge/chat` is one more route under `/bridge/`: same loopback `Host` check, same `Origin` rule (loopback page or `--allow-origin`), and it takes the **session token** the pairing code bought. No new credential. The daemon token does not open it.

The body is `{text, model, resume?}`. `model` must be `opus`, `sonnet` or `haiku`; `resume` must be a UUID (the id of an earlier reply); `text` is at most 20 000 characters. Nothing else reaches the command line. The process is started with a fixed argument list and no shell:

`claude -p --output-format stream-json --verbose --include-partial-messages --model <alias> --tools "" --strict-mcp-config --mcp-config <this server's shim> --allowedTools mcp__ck-cad__app_state,...(the eight tools above) --permission-mode dontAsk --setting-sources project --settings {"disableAllHooks":true} --disable-slash-commands --max-turns 24 --append-system-prompt <fixed text> [--resume <id>]`

The prompt goes on stdin. There are no built-in tools (no Bash, no file access), only the allow-listed tools of this server, anything else is refused without asking, and the working directory is an empty temporary folder that is removed when the daemon stops. One turn runs at a time; a second gets the `busy` error.

## Events (newline-delimited JSON)

`{type:'session', id}` (keep it to continue the conversation), `{type:'text', delta}`, `{type:'tool', id, name}`, `{type:'tool_result', id, ok}`, `{type:'done'}`, `{type:'error', code, detail?}` with `code` one of `claude_missing`, `not_logged_in`, `rate_limit`, `overloaded`, `cap` (the 24-step limit), `busy`, `bad_request`, `failed`. Tool inputs and results are not relayed (the scripts and the part stay between the process and the page). **Stop** is closing the request: the daemon sends the process SIGTERM (SIGKILL after 2 s).

## Other models (OpenRouter, DeepSeek, Kimi, Gemini, OpenAI, local servers)

A model id of the form `provider:model` (for example `deepseek:deepseek-chat`) goes to `packages/mcp/src/llm.ts` instead of Claude Code. It speaks the OpenAI-compatible chat API with streaming and tool calls, and runs the tool loop **in the local service**: the model's calls go to the same allow-listed tools Claude Code gets (nothing else is offered, anything else is refused), and the same events go back to the page. A turn is at most 24 steps. Conversations are kept in the service's memory (the last 8), so `resume` works the same way.

**Keys never touch the page.** A provider is on when its key is in the service's environment (`OPENROUTER_API_KEY`, `DEEPSEEK_API_KEY`, `MOONSHOT_API_KEY`, `GEMINI_API_KEY`, `OPENAI_API_KEY`) or in `llm.json` in the service's state folder. The page asks `GET /bridge/models` (session token) and gets only provider names and model ids, never a key. `llm.json`:

```json
{ "providers": {
  "deepseek": { "apiKey": "...", "models": ["deepseek-chat"] },
  "ollama":   { "baseUrl": "http://localhost:11434/v1", "noKey": true, "models": ["qwen3:14b"] },
  "mine":     { "label": "My gateway", "baseUrl": "https://example.test/v1", "apiKeyEnv": "MY_GATEWAY_KEY", "models": ["some-model"] } } }
```

A preset's base URL and default model ids are starting points and **unverified against live accounts**: every id in `LLM_PRESETS` (`llm.ts`) is unverified, namely OpenRouter `anthropic/claude-sonnet-4.5`, `deepseek/deepseek-chat`, `moonshotai/kimi-k2`, `google/gemini-2.5-pro`; DeepSeek `deepseek-chat`; Kimi `kimi-k2-0905-preview`; Gemini `gemini-2.5-pro`, `gemini-2.5-flash`; OpenAI `gpt-4.1`, `gpt-4.1-mini`. List your own models in `llm.json`. The model must support tool calling; the quality of edits depends on it. Images (screenshots) are not sent to these models. Errors: `key_missing` (provider not set up), `key_rejected` (HTTP 401/403), `model_unsupported` (HTTP 400/404/422, with the provider's message), plus `rate_limit`, `overloaded`, `cap`.

## Starting it

`node <checkout>/packages/mcp/bin/ck-mcp.mjs --pair [--allow-origin <page origin>]` starts the daemon if needed and prints a pairing code; the user enters it in the Chat panel (or Settings, Agent link). Once an agent has the MCP entry (setup step 2) it starts the service itself and gets the code with `bridge_pair`, so the everyday line is just "Pair with CivilKit CAD.". `CK_CLAUDE_BIN` names a different `claude` executable.

## The Chat tab while no agent is linked

The tab is driven by the state of the link (`apps/cad/src/chat/connectModel.ts` maps the link state and the error the service sent to one view; the bodies are in `Connect.tsx`, the texts to paste in `connectCopy.ts`, strings in `locales/chat.ts`). A status header is always on top: a dot (grey ring, amber, green, red; the same dot sits on the tab while another tab is open), a title and one small line, a Test button when connected, and a menu (Test connection, Disconnect, Setup (install again), How this works).

| State | Header | Body |
| --- | --- | --- |
| Never paired in this browser | Not set up | The one-time setup, three steps, one on screen at a time: install the service (a prompt for the chosen agent, or one terminal command), tell the agent where it is (the MCP entry), connect. A link says "I already have it running". |
| Paired before, not linked | Waiting for the pairing code | Tabs Claude Code, Codex, Other MCP client, Terminal; at the top a code block with the line to say to the agent ("Pair with CivilKit CAD.") or the terminal command, each with Copy; then the code entry. The setup is a small "Setup" link at the bottom. |
| Connecting | Connecting... | The entry, disabled. |
| Connected | Connected, and whether it can read only or edit | The conversation. Test connection is one round trip with the session (a request for a file that is not staged: `no_asset` means the session is good, 401 means it ended, no answer means the service is gone) and reports "Connection OK · n ms" or the matching problem. Disconnect ends the link (`bye`). |
| Wrong code, too many tries, expired, no code open | Not connected | One line saying what is wrong and what to do, the entry outlined in red for a wrong code. |
| The service refused the page (`origin_not_allowed`) | Not connected | The two lines that stop the service and start it again with `--allow-origin <this page's address>`. The flag only counts when the command starts the service, so a running one has to be stopped first. |
| Cannot reach the service | Not connected | The start command (from a page that is not on this computer also the restart lines, because a refused origin looks the same to the page as a service that is down), the Safari note, Try again. |
| Link lost | Connection lost, after 35 s Not running | The service stopped answering: start it, enter a new code. |

The pairing code is five boxes (port, then four groups of four); a paste into any box fills all five, dashes and spaces are ignored. A prompt to paste keeps every address on a line of its own and wraps at spaces only; a command does not wrap (it scrolls sideways); blocks over four lines are clipped with "Show all of it" and Copy always copies the whole text. The agent tab last used and the fact that a service has been paired are kept in this browser (`cad.chat.agent`, `cad.chat.seen`); no code, token or port is stored.

The MCP registration lines shown in setup step 2 (the `claude mcp add` line, the Codex `config.toml` block and the generic JSON block) follow `docs/mcp.md` and `packages/mcp/examples/`. **Unverified:** they have not been run through Claude Code or Codex for this panel, and the panel says so under them. When the page is not on this computer they carry `--allow-origin <page origin>`.

## Needs service changes

Not built, because each needs a change in `packages/mcp` (or `desktop/`) and the panel must not invent it:

* **Remember this browser.** A long-lived browser token bound to the page origin, issued at pairing and kept on the service (a hash, the origin, an expiry), so an everyday connect needs no code at all. Today every connect needs a fresh code by design (`docs/agent-bridge.md`). The panel has no "Remember this browser" box and no "Forget this browser" action until this exists; the decision (trade-offs: anything that can read the page's storage could drive the link) is the owner's.
* **Auto-detect.** A fixed default port and a credential-free `GET /bridge/ping` that answers allowed origins only with `{service, version, pairingOpen}`. Until then the panel cannot know that the service is running, so it never says "Service found" or "Looking for it every few seconds"; it learns about the service only when Connect is pressed. Test connection uses an existing route and needs a session.
* **A tries-left count** in the wrong-code error (`bad_code`), so the panel can say "4 tries left". It says "Check it and try again" and, once the service cancels the code, the five-tries message.
* **A one-command installer.** The install today is clone two repositories, install, build, download the wasm. A published launcher (for example a package that bundles the built service and the wasm) would make it one command; none exists.
* **Auto-start.** Starting the service at login, or from the desktop app with a native hand-over of the session (no code), is listed under "Not built" below and in `docs/desktop.md`.
* **Update available.** The service's version in the ping and a way to know the latest.
* **Connected in another tab / a second agent's code.** Needs more than one link on the service; the panel keeps today's behaviour (a new code ends the current link).

### Who answers, who is linked (Chat tab)

`GET /bridge/models` also returns `clients` (the MCP clients that sent `initialize` or a tool call to the service in the last 30 minutes: name, version, seconds since; names only, nothing else is kept; the in-app chat's own Claude Code is not counted while a chat turn runs) and `presets` (id, label and key variable of the known providers). The Chat tab uses them for: the line "Answers come from ..." (Claude Code, or the provider and model), a note that another agent is linked and works in its own window (the pairing code only buys the page a session; an MCP client drives the app from its own window, and the panel cannot call it back), an "Add a model" section (environment variable or `~/.ck-cad/llm.json`, copy text per provider, restart command), a privacy title that follows the provider, and a preselected model when a linked client's name matches a set-up provider (only when no model was chosen or saved). Tests: `chat/chat.test.tsx`, `packages/mcp/src/protocol.clients.test.ts`.

## Privacy

Sent to Claude, through the user's Claude Code: the message, the context boxes ticked (Selection: the selected ids; View: asks it to take a picture; Comments: the script saved with the part), and what the tools return (features, variables, pictures, the scripts it writes). Claude Code keeps its own session files on the user's computer, as it does for any use. Nothing is stored in the document.

## Tests

`packages/mcp/src/chat.http.test.ts` runs the real route against a FAKE `claude` (a node script printing canned stream-json): auth, input checks, the fixed argument list, events, resume, error codes, Stop, one-at-a-time. `apps/cad/src/chat/chat.test.tsx` covers the session, the panel and the provider with a fake provider / fake fetch. No real Claude Code, model or network is used in any test.

## Not built

A direct API-key provider (the `ChatProvider` interface in `chat/types.ts` is where it would go), starting the daemon from the Mac app, and sending the user's real camera.
