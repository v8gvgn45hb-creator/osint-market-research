// Reads chat exports. Every reader returns {s: source, c: chat id, n: chat title, t: ms, x: text, k: 0 prompt | 1 file}.
// With `replies` on, the AI's answers come along as k: 2. The brain leaves them out; the searchable history uses them.
const ms = v => v == null || v === '' ? 0 : typeof v === 'number' ? Math.round(v < 1e12 ? v * 1000 : v) : (Date.parse(v) || 0);
const dot = (s, c, n, t, x, k = 0) => ({ s, c: String(c), n: String(n || 'Untitled chat'), t: ms(t), x: String(x), k });
// What makes a dot the same dot in a later export. Gemini's chat ids are made up here and can shift, so they do not count.
const sameAs = d => [d.s, /^Gemini/.test(d.s) ? '' : d.c, d.t, d.k, d.x].join('\u0001');
const hash = s => { let h = 5381; for (let i = 0; i < s.length; i++) h = h * 33 ^ s.charCodeAt(i); return (h >>> 0).toString(36); };
// The dots inside a "My AI brain.html" that ai-memory wrote.
const unpack = m => m.d.map(([s, c, t, k, x, h]) => ({ s: m.s[s], c: String(m.c[c]), n: m.n[c], t, k, x, h }));
const pack = list => { const s = [], c = [], n = [], at = new Map(); return { s, c, n, d: list.map(r => { const key = r.s + '\u0001' + r.c; if (!at.has(key)) { at.set(key, c.length); c.push(r.c); n.push(r.n); } let i = s.indexOf(r.s); if (i < 0) i = s.push(r.s) - 1; return [i, at.get(key), r.t, r.k, r.x.length > 1500 ? r.x.slice(0, 1500) + '…' : r.x, r.h]; }) }; };
// Adds dots to a list. A dot both have stays one dot, and takes the text if only one side has it.
function merge(base, extra) {
  const out = base.map(d => ({ ...d })), by = new Map(out.map(d => [d.h, d])), chat = new Map(); let added = 0, filled = 0;
  for (const d of extra) { const b = by.get(d.h); if (b) chat.set(d.s + '\u0001' + d.c, b.c); }
  for (const d of extra) {
    const b = by.get(d.h); if (b) { if (!b.x && d.x) { b.x = d.x; b.n = d.n; filled++; } continue; }
    const q = { ...d, c: chat.get(d.s + '\u0001' + d.c) ?? d.c }; by.set(q.h, q); out.push(q); added++;
  }
  return { list: out, added, filled };
}

function readChatGPT(list, replies) {
  const out = [];
  for (const c of list) for (const node of Object.values(c.mapping || {})) {
    const m = node && node.message;
    const ai = m?.author?.role === 'assistant';
    if (!m || !(ai ? replies && (m.recipient || 'all') === 'all' && ['text', 'multimodal_text'].includes(m.content?.content_type) : m.author?.role === 'user') || m.metadata?.is_visually_hidden_from_conversation || m.content?.content_type === 'user_editable_context') continue;
    const id = c.conversation_id || c.id || c.title, t = m.create_time || c.create_time;
    const text = (m.content?.parts || []).map(p => typeof p === 'string' ? p : p?.text || '').join('\n').trim();
    if (text) out.push(dot('ChatGPT', id, c.title, t, text, ai ? 2 : 0));
    for (const a of m.metadata?.attachments || []) out.push(dot('ChatGPT', id, c.title, t, a.name || 'Unnamed file', 1));
  }
  return out;
}
function readClaude(list, replies) {
  const out = [];
  for (const c of list) for (const m of c.chat_messages || []) {
    const ai = m.sender !== 'human'; if (ai && !replies) continue;
    const t = m.created_at || c.created_at, text = (m.text || (m.content || []).map(b => b.text || '').join('\n')).trim();
    if (text) out.push(dot('Claude', c.uuid, c.name, t, text, ai ? 2 : 0));
    for (const a of [...(m.files || []), ...(m.attachments || [])]) out.push(dot('Claude', c.uuid, c.name, t, a.file_name || 'Unnamed file', 1));
  }
  return out;
}
// Google's log has no chats, only single prompts, so prompts less than 30 minutes apart are grouped.
function readGemini(list, replies) {
  const mine = list.filter(e => /gemini|bard/i.test([e.header, ...(e.products || [])].join(' ')) && e.title && e.time);
  const said = mine.filter(e => /^(Prompted|Asked|Said)\s/i.test(e.title));
  const use = (said.length ? said : mine).sort((a, b) => ms(a.time) - ms(b.time)), out = [];
  let last = -1e15, id = '', name = '';
  for (const e of use) {
    const t = ms(e.time), text = e.title.replace(/^(Prompted|Asked|Said)\s+/i, '').trim();
    if (t - last > 18e5) { id = 'g' + t; name = text.slice(0, 60); }
    last = t;
    out.push(dot('Gemini', id, name, t, text));
    const answer = replies && (e.safeHtmlItem || []).map(h => h.html || '').join('\n').replace(/<(br|\/p|\/li|\/h\d|\/tr)[^>]*>/gi, '\n').replace(/<[^>]+>/g, '').replace(/&(lt|gt|quot|#39|nbsp|amp);/g, (_, q) => ({ lt: '<', gt: '>', quot: '"', '#39': "'", nbsp: ' ', amp: '&' })[q]).trim();
    if (answer) out.push(dot('Gemini', id, name, t + 1, answer, 2));
    for (const a of e.attachedFiles || []) out.push(dot('Gemini', id, name, t, typeof a === 'string' ? a : a.name || 'Unnamed file', 1));
  }
  return out;
}
function parseCSV(s) {
  const rows = [[]]; let q = false, cell = '';
  s = s.replace(/^\uFEFF/, '');
  const sep = (s.split('\n', 1)[0].match(/;/g) || []).length > (s.split('\n', 1)[0].match(/,/g) || []).length ? ';' : ',';
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (q) { if (ch === '"') { if (s[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch; }
    else if (ch === '"') q = true;
    else if (ch === sep) { rows.at(-1).push(cell); cell = ''; }
    else if (ch === '\n') { rows.at(-1).push(cell); cell = ''; rows.push([]); }
    else if (ch !== '\r') cell += ch;
  }
  rows.at(-1).push(cell);
  return rows.filter(r => r.some(c => c.trim()));
}
function readCopilotCSV(text, replies) {
  const ai = r => who >= 0 && /^(ai|copilot|assistant|bot|microsoft)/i.test(r[who].trim());
  const [head, ...rows] = parseCSV(text), h = head.map(x => x.toLowerCase().replace(/[^a-z]/g, ''));
  const col = (...names) => h.findIndex(x => names.includes(x));
  const msg = col('messagecontent', 'message', 'prompt', 'content', 'text'), time = col('createdat', 'time', 'timestamp', 'date', 'datetime');
  const who = col('author', 'role', 'sender'), chat = col('chatname', 'conversation', 'conversationid', 'chat', 'title');
  if (msg < 0 || time < 0) return null;
  return rows.filter(r => r[msg]?.trim() && (replies || !ai(r)))
    .map(r => { const n = chat < 0 ? '' : r[chat]; return dot('Copilot', n || 'd' + String(r[time]).slice(0, 10), n || 'Copilot chat', r[time], r[msg].trim(), ai(r) ? 2 : 0); });
}
// Session logs that Claude Code (~/.claude/projects) and Codex (~/.codex/sessions) keep on disk.
function readJSONL(text, name, replies) {
  const out = [];
  for (const line of text.split('\n')) {
    let e; try { e = JSON.parse(line); } catch { continue; }
    const mine = e.type === 'user', ai = !mine && replies && (e.type === 'assistant' || e.payload?.role === 'assistant');
    if ((mine || ai && e.type === 'assistant') && e.message && !e.isMeta && !e.isSidechain && !e.isCompactSummary) {
      const c = e.message.content, x = (typeof c === 'string' ? c : (c || []).filter(b => b.type === 'text').map(b => b.text).join('\n')).trim();
      if (x && !/^<(command|local-command|system-reminder|task-notification)/.test(x)) out.push(dot('Claude Code', e.sessionId || name, (e.cwd || name).split(/[\\/]/).pop(), e.timestamp, x, ai ? 2 : 0));
    } else if (e.type === 'response_item' && e.payload?.type === 'message' && (ai || e.payload.role === 'user')) {
      const x = (e.payload.content || []).map(b => b.text || '').join('\n').trim();
      if (x && !/^(<|# AGENTS\.md)/.test(x)) out.push(dot('Codex', name, name.replace(/\.jsonl$/, ''), e.timestamp, x, ai ? 2 : 0));
    }
  }
  return out;
}
function readJSON(text, replies) {
  let j = JSON.parse(text);
  if (!Array.isArray(j)) j = j.conversations || [j];
  if (j.some(c => c?.chat_messages)) return readClaude(j, replies);
  if (j.some(c => c?.mapping)) return readChatGPT(j, replies);
  if (j.some(c => c?.header && c?.time)) return readGemini(j, replies);
  return null;
}
// Reads only the listed entries of a zip, so a 5 GB export with images never has to fit in memory.
async function readZip(blob, want) {
  const tail = new DataView(await blob.slice(Math.max(0, blob.size - 70000)).arrayBuffer());
  let e = tail.byteLength - 22; while (e >= 0 && tail.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw Error('not a complete zip file');
  let size = tail.getUint32(e + 12, true), off = tail.getUint32(e + 16, true);
  if (off === 0xffffffff || size === 0xffffffff || tail.getUint16(e + 10, true) === 0xffff) {
    const at = Number(tail.getBigUint64(e - 20 + 8, true)), z = new DataView(await blob.slice(at, at + 56).arrayBuffer());
    size = Number(z.getBigUint64(40, true)); off = Number(z.getBigUint64(48, true));
  }
  const d = new DataView(await blob.slice(off, off + size).arrayBuffer()), out = [];
  for (let p = 0; p + 46 <= d.byteLength && d.getUint32(p, true) === 0x02014b50;) {
    const nl = d.getUint16(p + 28, true), xl = d.getUint16(p + 30, true), cl = d.getUint16(p + 32, true), method = d.getUint16(p + 10, true);
    let cs = d.getUint32(p + 20, true), at = d.getUint32(p + 42, true); const us = d.getUint32(p + 24, true);
    const name = new TextDecoder().decode(new Uint8Array(d.buffer, p + 46, nl));
    for (let x = p + 46 + nl, end = x + xl; x + 4 <= end; x += 4 + d.getUint16(x + 2, true)) if (d.getUint16(x, true) === 1) {
      let q = x + 4; if (us === 0xffffffff) q += 8;
      if (cs === 0xffffffff) { cs = Number(d.getBigUint64(q, true)); q += 8; }
      if (at === 0xffffffff) at = Number(d.getBigUint64(q, true));
    }
    p += 46 + nl + xl + cl;
    if (!want(name)) continue;
    const l = new DataView(await blob.slice(at, at + 30).arrayBuffer()), s = at + 30 + l.getUint16(26, true) + l.getUint16(28, true), raw = blob.slice(s, s + cs);
    out.push({ name, text: await new Response(method ? raw.stream().pipeThrough(new DecompressionStream('deflate-raw')) : raw).text() });
  }
  return out;
}
const CHATS = /(^|\/)(conversations(-\d+)?\.json|My ?Activity\.json|MijnActiviteit\.json|[^/]*(copilot|activity)[^/]*\.csv)$/i;
async function readFile(file, replies) {
  const n = file.name.toLowerCase();
  if (n.endsWith('.zip')) {
    const parts = await readZip(file, x => CHATS.test(x) || /\.html$/i.test(x) && /activity|activiteit/i.test(x));
    if (parts.length && parts.every(p => /\.html$/i.test(p.name))) throw Error('this Google export is in HTML. Export again and choose JSON for My Activity');
    const got = parts.filter(p => !/\.html$/i.test(p.name)).flatMap(p => (/\.csv$/i.test(p.name) ? readCopilotCSV(p.text, replies) : readJSON(p.text, replies)) || []);
    if (!got.length) throw Error('no chats found inside this zip');
    return got;
  }
  if (n.endsWith('.tgz') || n.endsWith('.gz')) throw Error('choose .zip instead of .tgz when you export');
  if (n.endsWith('.html')) { const m = /<script id="mine" type="application\/json">(\{[^<]*)<\/script>/.exec(await file.text()); if (m) return unpack(JSON.parse(m[1])); }
  if (n.endsWith('.html')) throw Error('this is the HTML version. Export again and choose JSON');
  const got = n.endsWith('.csv') ? readCopilotCSV(await file.text(), replies) : n.endsWith('.jsonl') ? readJSONL(await file.text(), file.name, replies) : n.endsWith('.json') ? readJSON(await file.text(), replies) : null;
  if (!got?.length) throw Error('not a chat export I recognise');
  return got;
}
