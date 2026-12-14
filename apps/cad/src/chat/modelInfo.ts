// What the Chat tab can say about who answers and which other agent is linked: pure helpers over the service's /bridge/models reply,
// tested without the page. The service sends names only (never a key).
export interface AgentClient { name: string; version?: string; agoSec: number }
export interface ProviderInfo { id: string; label: string }
export interface Preset { id: string; label: string; keyEnv: string }

/** A client name that is a known provider's own app ("DeepSeek", "kimi-desktop", "Moonshot"...): the provider to preselect, if it is set up. */
export function providerForClient(client: string, providers: ProviderInfo[]): string | null {
  const n = client.toLowerCase();
  const alias: Record<string, string[]> = { kimi: ['moonshot'], gemini: ['google'], openai: ['chatgpt', 'gpt'] };
  for (const p of providers) {
    const words = [p.id.toLowerCase(), p.label.toLowerCase(), ...(alias[p.id] ?? [])];
    if (words.some((w) => w && n.includes(w))) return p.id;
  }
  return null;
}

/** The model id to preselect for the linked agents: the first model of the provider whose name matches a client. Null when nothing matches. */
export function prefillModel(clients: AgentClient[], providers: Array<ProviderInfo & { models: string[] }>): string | null {
  for (const c of clients) {
    const id = providerForClient(c.name, providers);
    const p = providers.find((x) => x.id === id);
    if (p?.models[0]) return `${p.id}:${p.models[0]}`;
  }
  return null;
}

export type Answerer = { kind: 'claude'; model: string } | { kind: 'provider'; provider: string; model: string };
export function answerer(model: string, providerLabels: Map<string, string>): Answerer {
  const i = model.indexOf(':');
  if (i < 0) return { kind: 'claude', model };
  const id = model.slice(0, i);
  return { kind: 'provider', provider: providerLabels.get(id) ?? id, model: model.slice(i + 1) };
}

/** The shape of the Claude choices: "Sonnet (balanced)" names a Claude model, so a provider's model is shown by its own name and provider. */
export const claudeShort = (model: string): string => model.charAt(0).toUpperCase() + model.slice(1);

export interface AddModel { id: string; label: string; env: string; json: string }
/** The two ways to add a model, per provider, as text to copy. The key stays a placeholder: the page never holds one. */
export function addModelSnippets(presets: Preset[] = DEFAULT_PRESETS): AddModel[] {
  const out: AddModel[] = presets.filter((p) => ['deepseek', 'kimi', 'openrouter'].includes(p.id)).map((p) => ({
    id: p.id, label: p.label, env: `${p.keyEnv}=<your key>`,
    json: JSON.stringify({ providers: { [p.id]: { apiKey: '<your key>' } } }, null, 2),
  }));
  out.push({ id: 'ollama', label: 'Ollama (this computer)', env: '', json: JSON.stringify({ providers: { ollama: { baseUrl: 'http://localhost:11434/v1', noKey: true, models: ['<a model you pulled>'] } } }, null, 2) });
  return out;
}
export const DEFAULT_PRESETS: Preset[] = [
  { id: 'deepseek', label: 'DeepSeek', keyEnv: 'DEEPSEEK_API_KEY' },
  { id: 'kimi', label: 'Kimi', keyEnv: 'MOONSHOT_API_KEY' },
  { id: 'openrouter', label: 'OpenRouter', keyEnv: 'OPENROUTER_API_KEY' },
];
