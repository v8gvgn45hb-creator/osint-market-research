import { test, before, after } from 'node:test'; import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync, renameSync, appendFileSync, chmodSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path'; import { spawnSync } from 'node:child_process';
const T = mkdtempSync(join(tmpdir(), 'hist-')); Object.assign(process.env, { AI_HISTORY_DIR: join(T, 'AI History'), CLAUDE_CONFIG_DIR: join(T, '.claude'), CODEX_HOME: join(T, '.codex') });
const H = await import('./history.mjs'), terms = join(T, 'terms.txt'); writeFileSync(terms, 'Acme\n'); let db;
const put = (p, x) => { mkdirSync(join(p, '..'), { recursive: true }); writeFileSync(p, typeof x === 'string' ? x : JSON.stringify(x)); };
const claude = [{ uuid: 'c1', name: 'Zero trust plan', created_at: '2026-01-02T10:00:00Z', chat_messages: [
  { sender: 'human', text: 'Which identity provider suits a zero trust rollout?', created_at: '2026-01-02T10:00:00Z' }, { sender: 'assistant', text: 'I suggest starting with segmentation. </script><script>alert(1)</script>', created_at: '2026-01-02T10:00:09Z' },
  { sender: 'human', text: 'Besluit: we kiezen voor segmentatie eerst, privé netwerk later', created_at: '2026-01-02T10:01:00Z' }, { sender: 'human', text: 'The segmentation budget for acme is 40k', created_at: '2026-01-02T10:02:00Z' }, { sender: 'human', text: 'password: hunter2222 segmentation', created_at: '2026-01-02T10:03:00Z' }] }];
const gem = (...x) => x.map(([title, time]) => ({ header: 'Gemini Apps', title: 'Prompted ' + title, time, products: ['Gemini Apps'], safeHtmlItem: [{ html: '<p>Use <b>oats</b> &amp; honey</p>' }] }));
const work = 'Author,ChatName,MessageContent,CreatedAt\nHuman,Merger talks,Secretword one,2026-02-01T08:00:00Z\nAI,Merger talks,Secretword reply,2026-02-01T08:00:05Z\nHuman,Merger talks,Secretword two,2026-02-01T09:00:00Z\n';
before(async () => { db = await H.open(); }); after(() => { db.close(); rmSync(T, { recursive: true, force: true }); });
const n = () => db.prepare('SELECT count(*) n FROM m').get().n, find = (query, o = {}) => H.search(db, { query, terms, ...o });

test('folders are private and ready for two work accounts', () => { assert.equal(statSync(H.HOME).mode & 0o777, 0o700); assert.equal(statSync(join(H.HOME, 'history.db')).mode & 0o777, 0o600); assert.ok(existsSync(join(H.WORK, 'Account A')) && existsSync(join(H.WORK, 'Account B'))); });
test('reads exports, unzipped folders and logs; repeats add nothing', async () => {
  put(join(H.PERSONAL, 'data-batch', 'conversations.json'), claude); put(join(H.PERSONAL, 'data-batch', 'users.json'), [{ email: 'x' }]);
  put(join(H.PERSONAL, 'Account Home', 'MyActivity.json'), gem(['granola recipe', '2026-03-01T09:00:00Z'], ['less sugar', '2026-03-01T09:10:00Z']));
  put(join(T, '.claude/projects/p/a.jsonl'), [{ type: 'user', sessionId: 's', cwd: '/x/router', timestamp: '2026-04-01T00:00:00Z', message: { content: 'fix the parser' } }, { type: 'assistant', sessionId: 's', cwd: '/x/router', timestamp: '2026-04-01T00:00:03Z', message: { content: [{ type: 'text', text: 'Parser repaired' }, { type: 'tool_use', name: 'x' }] } }].map(x => JSON.stringify(x)).join('\n') + '\n');
  const r = await H.sync(db); assert.deepEqual(r.errors, []); assert.equal(r.added, 5 + 4 + 2); assert.equal((await H.sync(db)).read, 0);
  put(join(H.PERSONAL, 'later.json'), claude.map(c => ({ ...c, name: 'Zero trust, renamed' }))); assert.equal((await H.sync(db)).added, 0); assert.equal(find('segmentatie').hits[0].chat, 'Zero trust, renamed');
  put(join(H.PERSONAL, 'Account Home', 'shorter.json'), gem(['less sugar', '2026-03-01T09:10:00Z'])); assert.equal((await H.sync(db)).added, 0, 'Gemini export that starts later');
  appendFileSync(join(T, '.claude/projects/p/a.jsonl'), JSON.stringify({ type: 'user', sessionId: 's', cwd: '/x/router', timestamp: '2026-04-01T00:01:00Z', message: { content: 'now add tests' } }) + '\n'); assert.equal((await H.sync(db)).added, 1);
});
test('finds by word, accent, prefix, title, tool and date', () => {
  assert.equal(find('prive').hits.length, 1); assert.equal(find('segment').hits.length, 2); assert.match(find('oats honey').hits[0].text, /oats & honey/); assert.equal(find('granola', { tool: 'gemini' }).hits[0].tool, 'Gemini (Home)');
  assert.equal(find('granola', { tool: 'ChatGPT' }).hits.length, 0); assert.ok(find('parser', { after: '2026-04-01', before: '2026-04-01' }).hits.length); assert.equal(find('parser', { before: '2026-03-31' }).hits.length, 0);
  assert.throws(() => find('x', { after: 'gisteren' }), /YYYY/); for (const q of ['"', '*', 'a AND (', '-- ;', 'NEAR(']) assert.doesNotThrow(() => find(q));
  assert.ok(find('trust unicorns').hits.length, 'falls back to any word');
});
test('blocked names and secrets are withheld everywhere', () => {
  const r = find('segmentation'); assert.equal(r.withheld, 2); assert.doesNotMatch(JSON.stringify(r), /acme|hunter/i);
  const c = JSON.stringify(H.read(db, { id: r.hits[0].id, around: 9, terms })); assert.doesNotMatch(c, /acme|hunter/i); assert.match(c, /withheld/);
});
test('work exports keep no text, no title and no answers', async () => {
  const f = join(H.WORK, 'Account A', 'copilot.csv'); put(f, work); assert.equal((await H.sync(db)).added, 2);
  assert.equal(find('secretword').hits.length, 0); assert.equal(find('merger').hits.length, 0); assert.ok(!H.chats(db, { terms }).some(c => /Copilot/.test(c.tool)));
  assert.equal(H.status(db).tools.find(t => t.tool === 'Copilot (Work A)').searchable, 0);
  db.exec('PRAGMA wal_checkpoint(TRUNCATE)'); for (const p of ['history.db', 'My AI brain.html']) assert.doesNotMatch(readFileSync(join(H.HOME, p), 'latin1'), /secretword|merger/i, p);
});
test('moved to the work folder and reread: the text is really gone', async () => {
  const a = join(H.PERSONAL, 'oops.csv'); put(a, work.replace(/Secretword/g, 'Mistakenword')); await H.sync(db); assert.equal(find('mistakenword').hits.length, 2);
  renameSync(a, join(H.WORK, 'Account B', 'oops.csv')); const logs = db.prepare("SELECT count(*) n FROM m WHERE src='log'").get().n; await H.sync(db, { reread: true }); assert.equal(find('mistakenword').hits.length, 0); assert.equal(db.prepare("SELECT count(*) n FROM m WHERE src='log'").get().n, logs);
  db.exec('PRAGMA wal_checkpoint(TRUNCATE)'); assert.doesNotMatch(readFileSync(join(H.HOME, 'history.db'), 'latin1'), /mistakenword/i);
});
test('broken files are reported, retried when changed, and do not stop the rest', async () => {
  const p = join(H.PERSONAL, 'half.zip'); put(p, 'half a download'); let r = await H.sync(db); assert.match(r.errors.join(), /half\.zip: not a complete zip/); r = await H.sync(db); assert.equal(r.read, 0); assert.equal(r.errors.length, 1); rmSync(p); assert.equal(H.status(db).errors.length, 0);
});
test('skipped project folders and broken settings leave logs out', async () => {
  put(join(H.HOME, 'settings.json'), { logs: true, skipFolders: ['client-x'] }); put(join(T, '.claude/projects/-x-client-x/b.jsonl'), JSON.stringify({ type: 'user', sessionId: 'q', cwd: '/x/client-x', timestamp: '2026-04-02T00:00:00Z', message: { content: 'hush' } })); await H.sync(db); assert.equal(find('hush').hits.length, 0);
  put(join(H.HOME, 'settings.json'), '{oops'); put(join(T, '.claude/projects/z/c.jsonl'), JSON.stringify({ type: 'user', sessionId: 'z', cwd: '/x/z', timestamp: '2026-04-02T00:00:00Z', message: { content: 'loud' } })); assert.match((await H.sync(db)).errors.join(), /settings/); assert.equal(find('loud').hits.length, 0); put(join(H.HOME, 'settings.json'), { logs: true, skipFolders: [] });
});
test('continue: hands the end of the session to Codex, without withheld text', async () => {
  const at = s => `2026-05-01T00:00:${s}Z`, L = (type, s, content) => JSON.stringify({ type, sessionId: 'w', cwd: '/x/webshop', timestamp: at(s), message: { content } });
  put(join(T, '.claude/projects/w/w.jsonl'), [L('user', '01', 'build "the" $(cart)'), L('assistant', '02', [{ type: 'text', text: 'Cart half done' }]), L('user', '03', 'token for Acme please')].join('\n')); await H.sync(db);
  const h = H.handover(db, { project: 'Webshop', terms }); assert.equal(h.sent, 2); assert.equal(h.withheld, 1); assert.doesNotMatch(h.prompt, /acme/i); assert.ok(h.prompt.indexOf('build') < h.prompt.indexOf('half done')); assert.throws(() => H.handover(db, { project: 'nope', terms }), /project folder/);
  const bin = join(T, 'bin'), dir = join(T, 'webshop'); mkdirSync(dir); put(join(bin, 'codex'), '#!/bin/sh\nprintf "%s|%s" "$#" "$1"\n'); chmodSync(join(bin, 'codex'), 0o755);
  const r = spawnSync(process.execPath, [new URL('cli.mjs', import.meta.url).pathname, 'continue'], { cwd: dir, encoding: 'utf8', env: { ...process.env, PATH: bin + ':' + process.env.PATH } }); assert.equal(r.status, 0, r.stderr); assert.match(r.stdout, /1\|Continue work/); assert.match(r.stdout, /build "the" \$\(cart\)/);
});
test('lessons: one note per heading, unchecked files wait, edits and deletions follow', async () => {
  const f = join(H.LESSONS, 'jan.md'), body = '## Prompt: compare vendors\nPrompt: Compare [SYSTEM TYPE] for [CLIENT]\n\n## Decision: vpn or ztna\nStatus: Decided\nChoice: ztna\n'; put(f, body + '\n## CHECK BEFORE SAVING\nNothing found\n');
  assert.match((await H.sync(db)).errors.join(), /jan\.md: not read yet/); assert.equal(find('ztna').hits.length, 0);
  put(f, body); await H.sync(db); const [h] = find('ztna choice').hits; assert.equal(h.from, 'Note'); assert.equal(h.tool, 'Lessons'); assert.equal(h.chat, 'Decision: vpn or ztna'); assert.equal(H.read(db, { id: h.id, terms }).total, 1);
  put(f, body.replace(/ztna/g, 'sase')); await H.sync(db); assert.equal(find('ztna').hits.length, 0); assert.ok(find('sase').hits.length);
  put(f, body + '## Decision: x\nChoice for Acme: sase\n'); await H.sync(db); { const r = find('sase acme'); assert.ok(r.withheld >= 1); assert.doesNotMatch(JSON.stringify(r.hits), /acme/i); } await H.sync(db, { reread: true }); assert.ok(find('ztna').hits.length);
  rmSync(f); await H.sync(db); assert.equal(find('ztna').hits.length, 0); assert.doesNotMatch(readFileSync(H.PAGE, 'utf8'), /vpn or/); assert.match(readFileSync(join(H.HOME, 'Prompt for work Copilot.txt'), 'utf8'), /CHECK BEFORE SAVING/);
});
test('usage works from dates alone', () => {
  const [u] = H.usage(db, { tool: 'Copilot (Work A)' }); assert.deepEqual([u.prompts, u.chats, u.activeDays, u.months['2026-02']], [2, 1, 1, 2]); assert.equal(u.days[6], 2); assert.match(H.usageText([u]), /2 prompts in 1 chats?/);
});
test('switching logs off removes what was read from them', async () => {
  const c = () => db.prepare("SELECT count(*) n FROM m WHERE src = 'log'").get().n; assert.ok(c() > 0); H.useLogs(db, false); await H.sync(db); assert.equal(c(), 0); assert.ok(n() > 0); H.useLogs(db, true); await H.sync(db); assert.ok(c() > 0);
});
test('the brain page holds the dots, safely', () => { const h = readFileSync(H.PAGE, 'utf8'), m = JSON.parse(h.match(/<script id="mine" type="application\/json">(.*?)<\/script>/s)[1]); assert.ok(m.d.length > 5); assert.equal(m.c.length, m.n.length); assert.ok(m.d.every(d => d[5])); assert.ok(m.d.every(d => d[3] < 2)); assert.doesNotMatch(readFileSync(new URL('../ai-brain/index.html', import.meta.url), 'utf8'), /id="mine"[^>]*>\s*\{/); });
test('Claude can use it: server round trip', async () => {
  const { Client } = await import('@modelcontextprotocol/sdk/client/index.js'), { StdioClientTransport } = await import('@modelcontextprotocol/sdk/client/stdio.js');
  const c = new Client({ name: 't', version: '1' }); await c.connect(new StdioClientTransport({ command: process.execPath, args: [new URL('server.mjs', import.meta.url).pathname], env: { ...process.env }, stderr: 'ignore' }));
  const call = async (name, args = {}) => (await c.callTool({ name, arguments: args })).content[0].text;
  try {
    assert.equal((await c.listTools()).tools.length, 5); assert.ok(c.getInstructions().length < 2000, String(c.getInstructions().length));
    const s = await call('search_history', { query: 'segmentatie eerst' }); assert.match(s, /2026-01-02, Claude, "Zero trust, renamed", You:/); const id = +s.match(/\[(\d+)\]/)[1];
    assert.match(await call('read_chat', { id }), /AI:\nI suggest starting/); assert.match(await call('list_chats', { tool: 'Claude Code' }), /"router", 2 prompts/); assert.match(await call('history_status'), /Copilot \(Work A\): 2 prompts.*dates only/); assert.match(await call('read_chat', { id: 999999 }), /no message/); assert.equal(await call('search_history', { query: 'xylofoon' }), 'Nothing found.');
  } finally { await c.close(); }
});
test('setup connects the desktop app without touching other settings', () => {
  const f = join(T, 'Claude', 'claude_desktop_config.json'); put(f, { theme: 'dark', mcpServers: { other: { command: 'x' } } }); mkdirSync(join(T, 'home'), { recursive: true });
  const r = spawnSync(process.execPath, [new URL('cli.mjs', import.meta.url).pathname, 'setup'], { encoding: 'utf8', env: { ...process.env, CLAUDE_DESKTOP_CONFIG: f, HOME: join(T, 'home') } }); assert.equal(r.status, 0, r.stderr); assert.match(r.stdout, /Claude Code: (connected|not found)/);
  const j = JSON.parse(readFileSync(f, 'utf8')); assert.equal(j.theme, 'dark'); assert.equal(j.mcpServers.other.command, 'x'); assert.match(j.mcpServers['ai-history'].args[0], /server\.mjs$/); assert.match(j.mcpServers['ai-router'].args[0], /ai-router.server\.mjs$/); assert.ok(j.mcpServers['ai-router'].env.PATH); assert.ok(existsSync(f + '.before-ai-history'));
});
