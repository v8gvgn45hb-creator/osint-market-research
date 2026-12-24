import { test } from 'node:test'; import assert from 'node:assert/strict'; import { createServer } from 'node:http';
import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { delimiter, join } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js'; import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { guard, loadProviders } from './providers.mjs';

test('guard stops secrets and blocked terms, lets normal prompts through', () => {
  const dir = mkdtempSync(join(tmpdir(), 'g-')), f = join(dir, 'b.txt'); writeFileSync(f, '# note\nAcme\nABC\n');
  assert.match(guard('password: hunter2222', f), /password/); assert.match(guard('-----BEGIN RSA PRIVATE KEY-----', f), /private key/); assert.match(guard('use ghp_' + 'a'.repeat(36), f), /token/);
  assert.match(guard('the acme network', f), /term 1/); assert.doesNotMatch(guard('the acme network', f), /acme/i);
  assert.equal(guard('Set password: [PASSWORD] in the abcde file', f), null); assert.equal(guard('Compare two DNS designs', join(dir, 'none')), null); rmSync(dir, { recursive: true });
});
test('Gemini key can come from the Mac Keychain', { skip: process.platform === 'win32' }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'k-')); writeFileSync(join(dir, 'security'), '#!/bin/sh\n[ "$3" = "ai-router GEMINI_API_KEY" ] && echo k3y\n'); chmodSync(join(dir, 'security'), 0o755);
  const old = { ...process.env }; delete process.env.GEMINI_API_KEY; process.env.PATH = dir + delimiter + old.PATH; try { assert.ok(loadProviders().gemini.ready); process.env.PATH = join(dir, 'none'); assert.ok(!loadProviders().gemini.ready); } finally { process.env = old; rmSync(dir, { recursive: true }); }
});
test('whole route: Claude side client, server, stand-ins for the other models', { skip: process.platform === 'win32' }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'r-')), bin = join(dir, 'bin'); mkdirSync(bin); let hits = 0;
  for (const f of ['server.mjs', 'providers.mjs', 'routing.md', 'package.json']) copyFileSync(new URL(f, import.meta.url), join(dir, f)); symlinkSync(new URL('node_modules', import.meta.url).pathname, join(dir, 'node_modules'));
  const web = createServer((q, r) => { hits++; let b = ''; q.on('data', d => b += d); q.on('end', () => { const j = JSON.parse(b); if (j.model === 'broken') { r.statusCode = 429; return r.end('{"error":{"message":"quota used up"}}'); } r.end(JSON.stringify({ choices: [{ message: { content: `${q.headers.authorization} ${j.model} ${j.messages[0].content}` } }] })); }); }); await new Promise(r => web.listen(0, '127.0.0.1', r));
  writeFileSync(join(dir, 'providers.json'), JSON.stringify({ local: { url: `http://127.0.0.1:${web.address().port}/v1/`, keyEnv: 'LOCAL_KEY', model: 'tiny' } })); writeFileSync(join(dir, 'blocked-terms.txt'), 'Acme\n');
  writeFileSync(join(bin, 'codex'), '#!/usr/bin/env node\nimport fs from "node:fs";const a=process.argv;let s="";process.stdin.on("data",d=>s+=d).on("end",()=>fs.writeFileSync(a[a.indexOf("-o")+1],"codex "+a[a.indexOf("--sandbox")+1]+" "+s))\n'); chmodSync(join(bin, 'codex'), 0o755);
  const c = new Client({ name: 't', version: '1' }); await c.connect(new StdioClientTransport({ command: process.execPath, args: [join(dir, 'server.mjs')], env: { PATH: bin + delimiter + join(process.execPath, '..'), LOCAL_KEY: 'k1' } }));
  const call = async (name, args = {}) => { const r = await c.callTool({ name, arguments: args }); return [!!r.isError, r.content[0].text]; };
  try {
    assert.match(c.getInstructions(), /You stay in charge/); assert.ok(c.getInstructions().length < 2000);
    const [, l] = await call('list_models'); assert.match(l, /chatgpt: ready/); assert.match(l, /gemini: not set up/); assert.match(l, /local: ready/);
    assert.deepEqual(await call('ask_model', { provider: 'chatgpt', prompt: 'hi "$(x)"' }), [false, 'codex read-only hi "$(x)"']);
    assert.deepEqual(await call('ask_model', { provider: 'local', prompt: 'hey', model: 'big' }), [false, 'Bearer k1 big hey']);
    const [e1, t1] = await call('ask_model', { provider: 'gemini', prompt: 'hi' }); assert.ok(e1); assert.match(t1, /GEMINI_API_KEY/);
    const [e2, t2] = await call('ask_model', { provider: 'local', prompt: 'x', model: 'broken' }); assert.ok(e2); assert.match(t2, /429: quota used up/);
    const before = hits, [e3, t3] = await call('compare_models', { prompt: 'about ACME' }); assert.ok(e3); assert.match(t3, /Not sent/); assert.equal(hits, before);
    const [e4, t4] = await call('compare_models', { prompt: 'q' }); assert.ok(!e4); assert.match(t4, /## chatgpt\ncodex/); assert.match(t4, /## local\nBearer/);
    assert.ok((await call('ask_model', { provider: 'chatgpt', prompt: 'q', model: 'a;rm' }))[0]);
  } finally { await c.close(); web.close(); rmSync(dir, { recursive: true, force: true }); }
});
