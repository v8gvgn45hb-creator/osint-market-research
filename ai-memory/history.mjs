// The history: one SQLite file with a text index. Everything stays in the folder "AI History" in your home folder.
import { createHash, randomBytes } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, openAsBlob, readFileSync, readdirSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, join, relative, sep } from 'node:path';
import { guard } from '../ai-router/providers.mjs';

const { readFile, readJSONL, sameAs, CHATS, hash, pack } = new Function(readFileSync(new URL('../ai-brain/tools/readers.js', import.meta.url), 'utf8') + ';return { readFile, readJSONL, sameAs, CHATS, hash, pack };')();
export const HOME = process.env.AI_HISTORY_DIR || join(homedir(), 'AI History');
export const PERSONAL = join(HOME, 'Personal'), WORK = join(HOME, 'Work, dates only'), PAGE = join(HOME, 'My AI brain.html');
const LOGS = [join(process.env.CLAUDE_CONFIG_DIR || join(homedir(), '.claude'), 'projects'), join(process.env.CODEX_HOME || join(homedir(), '.codex'), 'sessions')];
const SETTINGS = join(HOME, 'settings.json');

const NOTE = `Put your exports here. Claude picks them up by itself.

Personal            Everything in here becomes searchable, including the text.
Work, dates only    Only the tool, the date and the count are kept. The text is thrown away on reading.
                    Use one folder per account, such as "Account A" and "Account B".

Do not put a work export in Personal. If you did, move it and run: npm run sync -- --reread
My AI brain.html    Open this to see your brain. It is rebuilt after every import.
                    For your phone: load this file in the AI brain page on claude.ai.
settings.json       "logs": read Claude Code and Codex logs. "skipFolders": project folders whose logs to leave out.
`;
export function makeFolders() {
  mkdirSync(HOME, { recursive: true, mode: 0o700 }); chmodSync(HOME, 0o700);
  for (const d of [PERSONAL, join(WORK, 'Account A'), join(WORK, 'Account B')]) if (d === PERSONAL || !existsSync(WORK) || d.endsWith('B') && readdirSync(WORK).length === 1) mkdirSync(d, { recursive: true, mode: 0o700 });
  if (!existsSync(SETTINGS)) writeFileSync(SETTINGS, JSON.stringify({ logs: true, skipFolders: [] }, null, 2) + '\n', { mode: 0o600 });
  writeFileSync(join(HOME, 'READ ME.txt'), NOTE);
}

export async function open() {
  let DatabaseSync; try { ({ DatabaseSync } = await import('node:sqlite')); } catch { throw Error(`Node.js 22.13 or newer is needed. This is ${process.version}. Install the current version from nodejs.org.`); }
  makeFolders(); const file = join(HOME, 'history.db'), db = new DatabaseSync(file); chmodSync(file, 0o600);
  db.exec(`PRAGMA busy_timeout=20000; PRAGMA journal_mode=WAL; PRAGMA secure_delete=ON;
    CREATE TABLE IF NOT EXISTS m(id INTEGER PRIMARY KEY, h TEXT UNIQUE NOT NULL, s TEXT NOT NULL, c TEXT NOT NULL, n TEXT NOT NULL, t INTEGER NOT NULL, k INTEGER NOT NULL, x TEXT NOT NULL, src TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS m_chat ON m(s, c, t); CREATE INDEX IF NOT EXISTS m_time ON m(t);
    CREATE TABLE IF NOT EXISTS files(path TEXT PRIMARY KEY, sig TEXT, error TEXT); CREATE TABLE IF NOT EXISTS meta(k TEXT PRIMARY KEY, v TEXT);
    CREATE VIRTUAL TABLE IF NOT EXISTS f USING fts5(x, n, content='m', content_rowid='id', tokenize="unicode61 remove_diacritics 2");
    CREATE TRIGGER IF NOT EXISTS m_i AFTER INSERT ON m BEGIN INSERT INTO f(rowid, x, n) VALUES (new.id, new.x, new.n); END;
    CREATE TRIGGER IF NOT EXISTS m_d AFTER DELETE ON m BEGIN INSERT INTO f(f, rowid, x, n) VALUES ('delete', old.id, old.x, old.n); END;
    CREATE TRIGGER IF NOT EXISTS m_u AFTER UPDATE ON m BEGIN INSERT INTO f(f, rowid, x, n) VALUES ('delete', old.id, old.x, old.n); INSERT INTO f(rowid, x, n) VALUES (new.id, new.x, new.n); END;
    INSERT OR IGNORE INTO f(f, rank) VALUES ('secure-delete', 1);`);
  db.prepare('INSERT OR IGNORE INTO meta VALUES (?, ?)').run('salt', randomBytes(16).toString('hex'));
  return db;
}
const meta = (db, k) => db.prepare('SELECT v FROM meta WHERE k = ?').get(k)?.v;
const setMeta = (db, k, v) => db.prepare('INSERT INTO meta VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v').run(k, String(v));
function* walk(dir) {
  if (!existsSync(dir)) return;
  for (const e of readdirSync(dir, { withFileTypes: true })) { if (e.name.startsWith('.')) continue; const p = join(dir, e.name); if (e.isDirectory()) yield* walk(p); else if (e.isFile()) yield p; }
}
// "Personal/Account Home/export.zip" gives "Claude (Home)"; "Work, dates only/Account A/x.csv" gives "Copilot (Work A)".
function account(path, root) {
  const parts = relative(root, path).split(sep).slice(0, -1), a = parts.map(p => /^account (.+)$/i.exec(p)?.[1].replace(/[()]/g, '').trim()).find(Boolean);
  return root === WORK ? ` (${a ? 'Work ' + a : 'Work'})` : a ? ` (${a})` : '';
}

/** Switches reading of Claude Code and Codex logs on or off. Off also removes what was read from them. */
export function useLogs(db, on) {
  let s = {}; try { s = JSON.parse(readFileSync(SETTINGS, 'utf8')); } catch { /* replaced below */ }
  writeFileSync(SETTINGS, JSON.stringify({ skipFolders: [], ...s, logs: on }, null, 2) + '\n', { mode: 0o600 });
  if (!on) db.exec("BEGIN IMMEDIATE; DELETE FROM m WHERE src = 'log'; DELETE FROM files WHERE path LIKE '%.jsonl'; COMMIT;");
}
/** Reads what is new or changed. Returns {added, read, errors}. */
export async function sync(db, { reread = false } = {}) {
  if (reread) db.exec("BEGIN IMMEDIATE; DELETE FROM m WHERE src = 'export'; DELETE FROM files WHERE path NOT LIKE '%.jsonl'; COMMIT;");
  const salt = meta(db, 'salt'), out = { added: 0, read: 0, errors: [] };
  let set = { logs: true, skipFolders: [] }; try { set = { ...set, ...JSON.parse(readFileSync(SETTINGS, 'utf8')) }; } catch (e) { set.logs = false; out.errors.push(`settings.json cannot be read, so logs were skipped: ${e.message}`); }
  const jobs = [];
  for (const root of [PERSONAL, WORK]) for (const p of walk(root)) {
    const inner = relative(root, p).split(sep), top = inner.length === 1 || inner.length === 2 && /^account /i.test(inner[0]);
    // An export that Safari already unzipped holds many other files; only the chats matter. Loose files always count.
    if (/\.(zip|tgz)$/i.test(p) || top && /\.(json|csv|jsonl|html)$/i.test(p) || CHATS.test(inner.join('/')) || /(my ?activity|mijnactiviteit)\.html$/i.test(p)) jobs.push({ p, root });
  }
  if (set.logs) for (const root of LOGS) for (const p of walk(root)) if (p.endsWith('.jsonl')) jobs.push({ p, log: true });
  const known = db.prepare('SELECT sig, error FROM files WHERE path = ?'), done = db.prepare('INSERT INTO files VALUES (?, ?, ?) ON CONFLICT(path) DO UPDATE SET sig = excluded.sig, error = excluded.error');
  const add = db.prepare('INSERT INTO m(h, s, c, n, t, k, x, src) VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(h) DO UPDATE SET n = excluded.n WHERE n <> excluded.n'), count = db.prepare('SELECT count(*) n FROM m'), before = count.get().n;
  const skip = set.skipFolders.map(x => String(x).toLowerCase()).filter(Boolean);
  for (const { p, root, log } of jobs) {
    let st; try { st = statSync(p); } catch { continue; } // moved while we were looking
    const sig = st.size + ':' + Math.round(st.mtimeMs) + (log ? ':' + skip.join('|') : ''), had = known.get(p);
    if (had?.sig === sig) { if (had.error) out.errors.push(`${basename(p)}: ${had.error}`); continue; }
    let rows = [], error = null;
    try {
      if (log) { rows = readJSONL(readFileSync(p, 'utf8'), basename(p), true); if (skip.length && (skip.some(x => p.toLowerCase().includes(x)) || rows.some(r => skip.includes(r.n.toLowerCase())))) rows = []; }
      else rows = await readFile(Object.assign(await openAsBlob(p), { name: basename(p) }), true);
    } catch (e) { error = /string longer|Invalid string length|ERR_STRING_TOO_LONG/i.test(e.message + e.code) ? 'too large to read in one piece' : e.message; }
    const label = log ? '' : account(p, root);
    db.exec('BEGIN IMMEDIATE');
    try {
      for (const r of rows) {
        r.s += label; if (root === WORK && r.k === 2) continue;
        const h = createHash('sha256').update(salt + sameAs(r)).digest('hex').slice(0, 32);
        if (root === WORK) { r.c = createHash('sha256').update(salt + r.c).digest('hex').slice(0, 16); r.n = 'Chat'; r.x = ''; }
        add.run(h, r.s, r.c, r.n, Math.round(r.t), r.k, r.x, log ? 'log' : 'export');
      }
      done.run(p, sig, error); db.exec('COMMIT');
    } catch (e) { db.exec('ROLLBACK'); throw e; }
    out.read++; if (error) out.errors.push(`${basename(p)}: ${error}`);
  }
  out.added = count.get().n - before; setMeta(db, 'synced', Date.now());
  if (reread || out.added || !existsSync(PAGE)) writeBrain(db);
  return out;
}

/** Writes a copy of the brain page with your own dots in it. */
export function writeBrain(db) {
  const rows = db.prepare('SELECT s, c, n, t, k, x, h FROM m WHERE k < 2 ORDER BY t').all(); if (!rows.length) return;
  // The mark that recognises a dot matches the page's own, so loading both an export and this file does not double anything. Work rows have no text left, so they use the database's.
  for (const r of rows) r.h = hash(r.x ? sameAs(r) : r.h);
  const json = JSON.stringify(pack(rows)).replace(/</g, '\\u003c'), open = '<script id="mine" type="application/json">';
  const page = readFileSync(new URL('../ai-brain/index.html', import.meta.url), 'utf8'); if (!page.includes(open)) throw Error('ai-brain/index.html is out of date. Run: node ai-brain/tools/build.mjs');
  writeFileSync(PAGE + '.new', page.replace(open, () => open + json), { mode: 0o600 }); renameSync(PAGE + '.new', PAGE);
}

const day = t => t ? new Date(t).toLocaleDateString('sv-SE') : 'no date', who = ['You', 'File', 'AI'];
function filters({ tool, after, before }) {
  const w = [], a = [], at = (v, name) => { const t = Date.parse(/^\d{4}-\d\d-\d\d$/.test(v) ? v + 'T00:00:00' : v); if (Number.isNaN(t)) throw Error(`"${v}" is not a date. Write ${name} as YYYY-MM-DD.`); return t; };
  if (tool) { w.push('(lower(m.s) = lower(?) OR lower(m.s) LIKE lower(?))'); a.push(tool, tool.replace(/[%_]/g, '') + ' (%'); }
  if (after) { w.push('m.t >= ?'); a.push(at(after, 'after')); }
  if (before) { w.push('m.t < ? AND m.t > 0'); a.push(at(before, 'before') + (/^\d{4}-\d\d-\d\d$/.test(before) ? 864e5 : 0)); }
  return [w.length ? ' AND ' + w.join(' AND ') : '', a];
}
// Text with a secret or a blocked term never goes to Claude.
const held = (x, terms) => !!guard(x, terms);

export function search(db, { query, limit = 10, terms, ...f }) {
  const words = [...new Set((query.match(/[\p{L}\p{N}]+/gu) || []).map(w => w.toLowerCase()))].slice(0, 16); if (!words.length) return { hits: [], withheld: 0 };
  const [w, a] = filters(f), q = db.prepare(`SELECT m.*, snippet(f, 0, '', '', ' … ', 60) AS bit FROM f JOIN m ON m.id = f.rowid WHERE f MATCH ? AND m.x <> ''${w} ORDER BY bm25(f, 1.0, 0.6) LIMIT 200`);
  const star = x => `"${x}"` + (x.length > 3 ? '*' : ''), seen = new Set(), per = new Map(), hits = []; let withheld = 0;
  for (const join of words.length > 1 ? [' AND ', ' OR '] : [' AND ']) for (const r of hits.length < limit ? q.all(words.map(star).join(join), ...a) : []) {
    const chat = r.s + r.c; if (seen.has(r.id) || (per.get(chat) || 0) > 1 || hits.length >= limit) continue; seen.add(r.id);
    if (held(r.x + '\n' + r.n, terms)) { withheld++; continue; }
    per.set(chat, (per.get(chat) || 0) + 1); hits.push({ id: r.id, tool: r.s, chat: r.n, date: day(r.t), from: who[r.k], text: r.bit });
  }
  return { hits, withheld };
}
export function read(db, { id, around = 6, terms }) {
  const r = db.prepare('SELECT s, c, n FROM m WHERE id = ?').get(id); if (!r) return null;
  const all = db.prepare("SELECT id, t, k, x FROM m WHERE s = ? AND c = ? AND x <> '' ORDER BY t, id").all(r.s, r.c), at = all.findIndex(q => q.id === id), from = Math.max(0, at - around), to = Math.min(all.length, at + around + 1);
  const title = held(r.n, terms) ? '[title withheld]' : r.n;
  return { tool: r.s, chat: title, first: from + 1, last: to, total: all.length, messages: all.slice(from, to).map(q => ({ id: q.id, date: day(q.t), from: who[q.k], text: held(q.x, terms) ? '[withheld: looks like a secret or contains a blocked term]' : q.x.length > 4000 ? q.x.slice(0, 4000) + ' … [cut, ' + q.x.length + ' characters in total]' : q.x })) };
}
export function chats(db, { limit = 40, terms, ...f }) {
  const [w, a] = filters(f);
  const rows = db.prepare(`SELECT s, c, max(n) n, min(t) a, max(t) b, sum(k = 0) p, min(id) id FROM m WHERE x <> '' AND k <> 1${w} GROUP BY s, c ORDER BY b DESC LIMIT ?`).all(...a, limit);
  return rows.map(r => ({ id: r.id, tool: r.s, chat: held(r.n, terms) ? '[title withheld]' : r.n, first: day(r.a), last: day(r.b), prompts: r.p }));
}
/** The end of the latest Claude Code session in a project folder, as a prompt for another tool. */
export function handover(db, { project, terms, messages = 14, room = 14000 }) {
  const last = db.prepare("SELECT c, n FROM m WHERE s = 'Claude Code' AND lower(n) = lower(?) ORDER BY t DESC LIMIT 1").get(project);
  if (!last) throw Error(`There is no Claude Code session for a folder called "${project}". Go to the project folder first, then run this again. If logs are off in AI History/settings.json, there is nothing to hand over.`);
  const rows = db.prepare("SELECT t, k, x FROM m WHERE s = 'Claude Code' AND c = ? AND k <> 1 ORDER BY t DESC, id DESC LIMIT ?").all(last.c, messages); let left = room, withheld = 0; const part = [];
  for (const r of rows) { if (held(r.x, terms)) { withheld++; continue; } if (left < 200) break; const x = r.x.length > Math.min(left, 4000) ? r.x.slice(0, Math.min(left, 4000)) + ' … [cut]' : r.x; left -= x.length; part.unshift(`${r.k ? 'Claude' : 'User'}: ${x}`); }
  if (!part.length) throw Error('Every recent message was withheld, because it looks like it holds a secret or a blocked term. Nothing was sent.');
  return { sent: part.length, withheld, prompt: `Continue work that another AI assistant, Claude, started in this folder. Below is the end of that conversation, oldest first.\n\nBefore changing anything: look at the current files and at git status, since the last step may be half finished. Then say in a few lines where things stand and what you will do next, and wait for my go-ahead.\n\n--- conversation ---\n${part.join('\n\n')}\n--- end ---${withheld ? `\n\n${withheld} messages were left out for privacy.` : ''}` };
}
export function status(db) {
  return { folder: HOME, synced: Number(meta(db, 'synced')) || 0, tools: db.prepare("SELECT s tool, sum(k = 0) prompts, sum(k = 1) files, sum(k = 2) answers, max(t) newest, max(x <> '') searchable FROM m GROUP BY s ORDER BY s").all().map(r => ({ ...r, newest: day(r.newest) })), errors: db.prepare('SELECT path, error FROM files WHERE error IS NOT NULL').all().filter(r => existsSync(r.path)).map(r => `${basename(r.path)}: ${r.error}`) };
}
