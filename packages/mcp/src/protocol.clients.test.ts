import { describe, expect, it, vi } from 'vitest';
import { McpProtocol, type Backend } from './protocol';

const backend = { tools: () => [], call: async () => ({ content: [{ type: 'text', text: 'ok' }] }), resources: () => [], readResource: async () => null } as unknown as Backend;
const hello = (name: unknown, version?: string) => ({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', clientInfo: { name, version } } });

describe('MCP clients the service has seen', () => {
  it('records the name from initialize, newest first, and nothing else', async () => {
    const p = new McpProtocol(backend);
    expect(p.mcpClients()).toEqual([]);
    const now = vi.spyOn(Date, 'now');
    now.mockReturnValue(1_000_000); await p.handle(hello('deepseek-app', '1.2'));
    now.mockReturnValue(1_005_000); await p.handle(hello('other'));
    now.mockRestore();
    const c = p.mcpClients(60_000, 1_010_000);
    expect(c.map((x) => x.name)).toEqual(['other', 'deepseek-app']);
    expect(c[1]).toMatchObject({ name: 'deepseek-app', version: '1.2' });
    expect(Object.keys(c[0]).sort()).toEqual(['agoSec', 'name']);
  });
  it('drops a client that has been quiet and ignores bad names', async () => {
    const p = new McpProtocol(backend);
    await p.handle(hello('old'));
    await p.handle(hello(42)); await p.handle(hello('  '));
    expect(p.mcpClients(60_000, Date.now() + 31 * 60_000)).toEqual([]);
    expect(p.mcpClients().map((x) => x.name)).toEqual(['old']);
  });
  it('a tool call keeps the last client fresh; nothing is counted while the in-app chat runs', async () => {
    const p = new McpProtocol(backend);
    await p.handle(hello('a'));
    const t0 = p.mcpClients(1e9, Date.now() + 10 * 60_000)[0].agoSec;
    await p.handle({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'x', arguments: {} } });
    expect(p.mcpClients(1e9, Date.now() + 10 * 60_000)[0].agoSec).toBeLessThanOrEqual(t0);
    p.ignoreClients = () => true;
    await p.handle(hello('claude-code'));
    expect(p.mcpClients().map((x) => x.name)).toEqual(['a']);
  });
  it('keeps at most 16 clients, dropping the quietest, and stores nothing but name and version', async () => {
    const p = new McpProtocol(backend);
    const now = vi.spyOn(Date, 'now');
    for (let i = 0; i < 20; i++) { now.mockReturnValue(1_000_000 + i * 1000); await p.handle({ ...hello(`c${i}`, '1'), params: { ...hello(`c${i}`, '1').params, prompt: 'private text', document: { secret: 1 } } }); }
    now.mockRestore();
    const c = p.mcpClients(1e9, 1_100_000);
    expect(c.length).toBe(16);
    expect(c.map((x) => x.name)).not.toContain('c0');
    expect(c.map((x) => x.name)).toContain('c19');
    expect(JSON.stringify(c)).not.toMatch(/private|secret/);
  });
});
