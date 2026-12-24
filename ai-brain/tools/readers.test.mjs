// node --test tools/readers.test.mjs
import { test } from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs'; import { deflateRawSync } from 'node:zlib';
const R = new Function(readFileSync(new URL('readers.js', import.meta.url), 'utf8') + ';return {readFile,readJSON,readCopilotCSV,readJSONL,parseCSV,sameAs,hash,pack,unpack,merge}')();
function zip(files) { // minimal zip writer: one stored and otherwise deflated entries
  const L = [], C = []; let off = 0;
  files.forEach(([name, body], i) => {
    const n = Buffer.from(name), raw = Buffer.from(body), m = i ? 8 : 0, d = m ? deflateRawSync(raw) : raw, l = Buffer.alloc(30), c = Buffer.alloc(46);
    l.writeUInt32LE(0x04034b50); l.writeUInt16LE(m, 8); l.writeUInt32LE(d.length, 18); l.writeUInt32LE(raw.length, 22); l.writeUInt16LE(n.length, 26);
    c.writeUInt32LE(0x02014b50); c.writeUInt16LE(m, 10); c.writeUInt32LE(d.length, 20); c.writeUInt32LE(raw.length, 24); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(off, 42);
    L.push(l, n, d); C.push(c, n); off += 30 + n.length + d.length;
  });
  const cd = Buffer.concat(C), e = Buffer.alloc(22); e.writeUInt32LE(0x06054b50); e.writeUInt16LE(files.length, 8); e.writeUInt16LE(files.length, 10); e.writeUInt32LE(cd.length, 12); e.writeUInt32LE(off, 16);
  return Buffer.concat([...L, cd, e]);
}
const file = (name, body) => Object.assign(new Blob([body]), { name });
export const gpt = [{ conversation_id: 'a', title: 'Trip', create_time: 1.7e9, mapping: {
  r: { message: null }, u: { message: { author: { role: 'user' }, create_time: 1700000100.5, content: { content_type: 'multimodal_text', parts: [{ asset_pointer: 'x' }, 'Plan Lisbon'] }, metadata: { attachments: [{ name: 'map.png' }] } } },
  s: { message: { author: { role: 'assistant' }, create_time: 1700000101, content: { parts: ['Sure'] } } }, h: { message: { author: { role: 'user' }, content: { content_type: 'user_editable_context', parts: [] } } } } }];
export const claude = [{ uuid: 'c1', name: '', created_at: '2026-01-02T10:00:00Z', chat_messages: [
  { sender: 'human', text: 'Review this', created_at: '2026-01-02T10:00:01Z', attachments: [{ file_name: 'deck.pptx' }], files: [] }, { sender: 'assistant', text: 'ok' },
  { sender: 'human', text: '', content: [{ type: 'text', text: 'Again' }], created_at: '2026-01-02T10:05:00Z' }] }];
const gem = [{ header: 'Gemini Apps', title: 'Prompted what is DNS', time: '2026-03-01T09:00:00Z', products: ['Gemini Apps'] }, { header: 'Gemini Apps', title: 'Prompted and DNSSEC', time: '2026-03-01T09:10:00Z', products: ['Gemini Apps'] },
  { header: 'Gemini Apps', title: 'Prompted soup recipe', time: '2026-03-01T15:00:00Z', products: ['Gemini Apps'], attachedFiles: ['fridge.jpg'] }, { header: 'Gemini Apps', title: 'Gave feedback', time: '2026-03-01T15:01:00Z' }, { header: 'Search', title: 'Searched for x', time: '2026-03-01T15:01:00Z' }];

test('ChatGPT: only my prompts and files', () => { const d = R.readJSON(JSON.stringify(gpt)); assert.deepEqual(d.map(x => [x.s, x.x, x.k, x.t]), [['ChatGPT', 'Plan Lisbon', 0, 1700000100500], ['ChatGPT', 'map.png', 1, 1700000100500]]); });
test('Claude: both text layouts, files, untitled chat', () => { const d = R.readJSON(JSON.stringify(claude)); assert.deepEqual(d.map(x => x.x), ['Review this', 'deck.pptx', 'Again']); assert.equal(d[0].n, 'Untitled chat'); });
test('Gemini: grouped by pause, other products ignored', () => { const d = R.readJSON(JSON.stringify(gem)); assert.deepEqual(d.map(x => x.x), ['what is DNS', 'and DNSSEC', 'soup recipe', 'fridge.jpg']); assert.equal(new Set(d.map(x => x.c)).size, 2); });
test('Gemini: other languages keep every entry', () => { const d = R.readJSON(JSON.stringify([{ header: 'Gemini-apps', title: 'Je vroeg: hoi', time: '2026-03-01T09:00:00Z', products: ['Gemini-apps'] }])); assert.equal(d.length, 1); });
test('Copilot: comma, semicolon, quotes, both header styles', () => {
  const a = R.readCopilotCSV('\uFEFFAuthor,ChatName,MessageContent,CreatedAt\r\nHuman,Budget,"Hi, ""you""\nline 2",2026-02-01T08:00:00Z\r\nAI,Budget,Hello,2026-02-01T08:00:02Z\r\n'); assert.deepEqual(a.map(x => x.x), ['Hi, "you"\nline 2']);
  const b = R.readCopilotCSV('Timestamp;ClientApp;Prompt\n2026-02-01T08:00:00Z;Word;Shorten this\n'); assert.equal(b[0].x, 'Shorten this'); assert.ok(b[0].t > 0); assert.equal(R.readCopilotCSV('a,b\n1,2'), null);
});
test('Claude Code and Codex logs', () => {
  const d = R.readJSONL([{ type: 'user', sessionId: 's', cwd: 'C:\\work\\app', timestamp: '2026-01-01T00:00:00Z', message: { role: 'user', content: 'fix the bug' } }, { type: 'user', message: { content: [{ type: 'tool_result', content: 'x' }] } }, { type: 'user', isMeta: true, message: { content: 'meta' } },
    { type: 'response_item', timestamp: '2026-01-01T00:00:00Z', payload: { type: 'message', role: 'user', content: [{ type: 'input_text', text: 'add tests' }] } }].map(x => JSON.stringify(x)).join('\n') + '\nbroken{', 'r.jsonl');
  assert.deepEqual(d.map(x => [x.s, x.x, x.n]), [['Claude Code', 'fix the bug', 'app'], ['Codex', 'add tests', 'r']]);
});
test('zip: finds split chat files, skips the rest', async () => { const d = await R.readFile(file('e.zip', zip([['x/readme.json', '{}'], ['conversations-000.json', JSON.stringify(gpt)], ['x/conversations-001.json', JSON.stringify(gpt)], ['img/a.png', 'zzz']]))); assert.equal(d.length, 4); });
test('clear errors', async () => {
  await assert.rejects(R.readFile(file('t.zip', zip([['a', 'b'], ['Takeout/My Activity/Gemini Apps/MyActivity.html', '<p>']]))), /choose JSON/);
  await assert.rejects(R.readFile(file('t.zip', zip([['a', 'b']]))), /no chats/); await assert.rejects(R.readFile(file('t.zip', 'nope'.repeat(20))), /complete zip/); await assert.rejects(R.readFile(file('a.json', '[{"a":1}]')), /recognise/); await assert.rejects(R.readFile(file('a.tgz', '')), /\.zip/);
});
export { zip, gem };

test('merge: one dot per prompt, text filled in, chats stay together', () => {
  const mk = (c, x, t) => { const d = { s: 'Claude', c, n: 'T', t, x, k: 0 }; d.h = R.hash(R.sameAs(d)); return d; }, a = mk('u', 'one', 1), b = mk('u', 'two', 2), bare = d => ({ ...d, c: 'zz', n: 'Chat', x: '' });
  const r = R.merge([bare(a)], [a, b]); assert.deepEqual([r.added, r.filled, r.list.length], [1, 1, 2]); assert.equal(r.list[0].x, 'one'); assert.equal(new Set(r.list.map(d => d.c)).size, 1); assert.deepEqual(R.unpack(R.pack([a, b])), [a, b]);
});
test('brain page from ai-memory can be loaded', async () => {
  const d = { s: 'Claude', c: 'u', n: '</script>', t: 1, k: 0, x: 'a < b', h: 'q' }, h = '<script id="mine" type="application/json">' + JSON.stringify(R.pack([d])).replace(/</g, '\\u003c') + '</script>'; assert.deepEqual(await R.readFile(file('My AI brain.html', h)), [d]);
});
