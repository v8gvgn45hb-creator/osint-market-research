#!/usr/bin/env node
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { readFileSync } from 'node:fs';
import { z } from 'zod';
import { guard, loadProviders } from './providers.mjs';

const providers = loadProviders(), names = Object.keys(providers);
const text = (t, isError = false) => ({ content: [{ type: 'text', text: t }], isError });
const server = new McpServer({ name: 'ai-router', version: '1.0.0' }, { instructions: readFileSync(new URL('routing.md', import.meta.url), 'utf8') });

async function ask(name, prompt, model) {
  const p = providers[name];
  if (!p.ready) return { ok: false, text: `${name} is not set up. To fix it: ${p.fix}` };
  try { const a = await p.ask(prompt, model); return a ? { ok: true, text: a } : { ok: false, text: `${name} returned an empty answer` }; }
  catch (e) { return { ok: false, text: `${name} failed: ${e.message}` }; }
}
const refuse = why => text(`Not sent: ${why}. Nothing left this computer. Tell the user.`, true);

server.registerTool('list_models', { description: 'Shows which other AI models can be asked, how each one connects, and how to set up those that are missing.', annotations: { readOnlyHint: true } },
  async () => text(names.map(n => `${n}: ${providers[n].ready ? 'ready' : 'not set up, ' + providers[n].fix} (${providers[n].via})`).join('\n')));

server.registerTool('ask_model', {
  description: 'Asks one other AI model a self-contained question and returns its answer. It cannot see this conversation or any files.',
  inputSchema: { provider: z.enum(names), prompt: z.string().min(1).describe('Everything the model needs: goal, facts, limits, wanted output. No client names or secrets.'), model: z.string().optional().describe('Exact model ID. Leave out for the default.') }, annotations: { readOnlyHint: true, openWorldHint: true }
}, async ({ provider, prompt, model }) => { const why = guard(prompt); if (why) return refuse(why); const r = await ask(provider, prompt, model); return text(r.text, !r.ok); });

server.registerTool('compare_models', {
  description: 'Asks several AI models the same self-contained question at the same time, for a second opinion on something important.',
  inputSchema: { prompt: z.string().min(1).describe('Everything the models need. No client names or secrets.'), providers: z.array(z.enum(names)).min(1).optional().describe('Leave out to ask every model that is set up.') }, annotations: { readOnlyHint: true, openWorldHint: true }
}, async ({ prompt, providers: which }) => {
  const why = guard(prompt); if (why) return refuse(why);
  const list = [...new Set(which || names.filter(n => providers[n].ready))]; if (!list.length) return text('No other model is set up yet. Call list_models for the steps.', true);
  const r = await Promise.all(list.map(n => ask(n, prompt)));
  return text(r.map((a, i) => `## ${list[i]}${a.ok ? '' : ' (no answer)'}\n${a.text}`).join('\n\n'), r.every(a => !a.ok));
});
await server.connect(new StdioServerTransport());
