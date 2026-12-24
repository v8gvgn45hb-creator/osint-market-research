#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { HOME, PAGE, open, search, status, sync } from './history.mjs';

const [cmd = 'status', ...rest] = process.argv.slice(2), server = fileURLToPath(new URL('server.mjs', import.meta.url)), say = console.log;
function show(db) {
  for (const t of status(db).tools) say(`  ${t.tool.padEnd(24)} ${String(t.prompts).padStart(7)} prompts  ${String(t.answers).padStart(7)} answers  newest ${t.newest}${t.searchable ? '' : '  (dates only)'}`);
}
async function doSync(db, reread) { const r = await sync(db, { reread }); say(`Read ${r.read} new or changed files, ${r.added} new items.`); for (const e of new Set(r.errors)) say('  Problem: ' + e); show(db); }
function connectCode() {
  if (spawnSync('claude', ['--version']).error) return 'Claude Code: not found, skipped';
  spawnSync('claude', ['mcp', 'remove', '--scope', 'user', 'ai-history']);
  const r = spawnSync('claude', ['mcp', 'add', '--scope', 'user', 'ai-history', '--', process.execPath, server], { encoding: 'utf8' });
  return r.status ? 'Claude Code: failed. ' + (r.stderr || r.stdout).trim() : 'Claude Code: connected';
}
function connectDesktop() {
  const file = process.env.CLAUDE_DESKTOP_CONFIG || join(homedir(), 'Library', 'Application Support', 'Claude', 'claude_desktop_config.json');
  if (!existsSync(dirname(file))) return 'Claude desktop app: not found, skipped';
  let c = {}; if (existsSync(file)) { const raw = readFileSync(file, 'utf8'); try { c = raw.trim() ? JSON.parse(raw) : {}; } catch { return 'Claude desktop app: its settings file is not valid JSON, so I left it alone'; } if (!existsSync(file + '.before-ai-history')) copyFileSync(file, file + '.before-ai-history'); }
  c.mcpServers = { ...c.mcpServers, 'ai-history': { command: process.execPath, args: [server] } };
  writeFileSync(file + '.new', JSON.stringify(c, null, 2) + '\n', { mode: 0o600 }); renameSync(file + '.new', file); return 'Claude desktop app: connected. Quit it fully (Cmd+Q) and open it again';
}
try {
  const db = await open();
  if (cmd === 'setup') {
    await doSync(db); say('\n' + connectCode() + '\n' + connectDesktop() + `\n\nYour folder: ${HOME}\nPut exports in "Personal". ${existsSync(PAGE) ? 'Your brain: open "My AI brain.html" there.' : ''}`);
    if (process.platform === 'darwin' && !process.env.AI_HISTORY_DIR) spawnSync('open', [HOME]);
  } else if (cmd === 'sync') await doSync(db, rest.includes('--reread'));
  else if (cmd === 'search') { const terms = new URL('no-terms', import.meta.url), { hits, withheld } = search(db, { query: rest.join(' '), terms }); for (const h of hits) say(`${h.date}  ${h.tool}  "${h.chat}"  ${h.from}: ${h.text.replace(/\s+/g, ' ')}\n`); if (!hits.length) say('Nothing found.'); if (withheld) say(withheld + ' withheld: they look like a secret.'); }
  else if (cmd === 'status') { say(HOME); show(db); for (const e of status(db).errors) say('  Problem: ' + e); }
  else say('Use: setup, sync, sync --reread, status, or search <words>');
  db.close();
} catch (e) { console.error(e.message); process.exit(1); }
