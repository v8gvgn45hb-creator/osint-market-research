import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';

const env = process.env, MIN = 60_000, win = process.platform === 'win32';
const onPath = cmd => (env.PATH || '').split(delimiter).some(d => ['', '.cmd', '.exe'].some(x => existsSync(join(d, cmd + x))));

// A key from the environment, or on a Mac from the Keychain, where setup-mac.sh puts it.
const key = name => env[name] || (onPath('security') && spawnSync('security', ['find-generic-password', '-s', 'ai-router ' + name, '-w'], { encoding: 'utf8', timeout: 20_000 }).stdout?.trim()) || '';

async function post(url, headers, body) {
  const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body), signal: AbortSignal.timeout(5 * MIN) });
  const text = await r.text(); let j; try { j = JSON.parse(text); } catch { /* handled below */ }
  if (!r.ok || !j) throw Error(`HTTP ${r.status}: ${(j?.error?.message || text).slice(0, 400)}`);
  return j;
}
// Runs a vendor's own command-line tool in an empty folder, so it cannot read your project.
function run(cmd, args, stdin, outFile) {
  const cwd = mkdtempSync(join(tmpdir(), 'ai-router-')), full = args.map(a => a === '{cwd}' ? cwd : a === '{out}' ? join(cwd, outFile) : a);
  return new Promise((ok, no) => {
    const p = spawn(cmd, full, { cwd, shell: win, stdio: ['pipe', 'pipe', 'pipe'] }); let out = '', err = '';
    const t = setTimeout(() => { p.kill(); no(Error(cmd + ' took longer than 5 minutes')); }, 5 * MIN);
    p.stdout.on('data', d => out += d); p.stderr.on('data', d => err += d); p.on('error', e => { clearTimeout(t); no(e); }); p.stdin.on('error', () => {}); p.stdin.end(stdin);
    p.on('close', c => { clearTimeout(t); if (c) return no(Error(`${cmd} stopped with code ${c}: ${(err || out).trim().slice(-400)}`)); try { ok((outFile ? readFileSync(join(cwd, outFile), 'utf8') : out).trim()); } catch (e) { no(e); } });
  }).finally(() => rmSync(cwd, { recursive: true, force: true }));
}
// Windows needs a shell to start npm tools, so a model name must be plain there and everywhere.
const plainName = m => { if (m && !/^[\w.:/-]+$/.test(m)) throw Error('That model name contains characters that are not allowed.'); return m; };

export function loadProviders(file = new URL('providers.json', import.meta.url)) {
  const gemini = key('GEMINI_API_KEY');
  const list = {
    chatgpt: env.OPENAI_API_KEY
      ? { via: 'OpenAI API key', ready: true, ask: async (prompt, m) => { const j = await post('https://api.openai.com/v1/responses', { authorization: 'Bearer ' + env.OPENAI_API_KEY }, { model: m || env.OPENAI_MODEL || 'gpt-6.2-sol', input: prompt, store: false }); return (j.output || []).flatMap(o => o.content || []).filter(c => c.type === 'output_text').map(c => c.text).join('\n'); } }
      : { via: 'Codex CLI, signed in with your ChatGPT account', ready: onPath('codex'), fix: 'npm install -g @openai/codex, then codex login', ask: (prompt, m) => run('codex', ['exec', '--sandbox', 'read-only', '--skip-git-repo-check', '--ephemeral', '--ignore-user-config', '-C', '{cwd}', ...(m ? ['-m', plainName(m)] : []), '-o', '{out}', '-'], prompt, 'answer.txt') },
    gemini: { via: 'Gemini API key', ready: !!gemini, fix: 'create a key at aistudio.google.com, then run setup-mac.sh again or set GEMINI_API_KEY', ask: async (prompt, m) => { const j = await post(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(plainName(m || env.GEMINI_MODEL || 'gemini-pro-latest'))}:generateContent`, { 'x-goog-api-key': gemini }, { contents: [{ role: 'user', parts: [{ text: prompt }] }] }); return (j.candidates?.[0]?.content?.parts || []).filter(p => !p.thought).map(p => p.text || '').join(''); } },
    // On Windows the prompt would have to pass through a shell, which is not safe, so use WSL there.
    copilot: { via: 'GitHub Copilot CLI (not Microsoft 365 Copilot)', ready: !win && onPath('copilot'), fix: win ? 'run Claude Code inside WSL to use this one' : 'npm install -g @github/copilot, then copilot login', ask: (prompt, m) => run('copilot', ['-p', prompt, '-s', '--no-ask-user', '--no-custom-instructions', '--disable-builtin-mcps', '--deny-tool', 'shell', 'write', ...(m ? ['--model', plainName(m)] : [])], '') }
  };
  // Anything that speaks the OpenAI chat format: Mistral, DeepSeek, OpenRouter, Ollama on your own machine.
  if (existsSync(file)) for (const [name, c] of Object.entries(JSON.parse(readFileSync(file, 'utf8')))) list[name] = {
    via: c.url, ready: !c.keyEnv || !!env[c.keyEnv], fix: 'set ' + c.keyEnv,
    ask: async (prompt, m) => (await post(c.url.replace(/\/$/, '') + '/chat/completions', c.keyEnv ? { authorization: 'Bearer ' + env[c.keyEnv] } : {}, { model: m || c.model, messages: [{ role: 'user', content: prompt }] })).choices?.[0]?.message?.content || ''
  };
  return list;
}

const SECRETS = [[/-----BEGIN [A-Z ]*PRIVATE KEY-----/, 'a private key'], [/\b(sk-[\w-]{20,}|AKIA[0-9A-Z]{16}|gh[pousr]_\w{30,}|github_pat_\w{30,}|xox[abprs]-[\w-]{10,}|AIza[\w-]{30,}|eyJ[\w-]{10,}\.eyJ[\w-]{10,}\.[\w-]+)/, 'an access key or token'], [/\b(password|passwd|wachtwoord|client_secret|api[_-]?key)\s*[:=]\s*["']?[^\s"'\[<{$]{6,}/i, 'a password or key']];
// Returns why a prompt may not be sent, or null. It names the rule but does not repeat the match.
export function guard(prompt, file = new URL('blocked-terms.txt', import.meta.url)) {
  for (const [re, what] of SECRETS) if (re.test(prompt)) return `it looks like it contains ${what}`;
  const terms = existsSync(file) ? readFileSync(file, 'utf8').split(/\r?\n/).map(t => t.trim()).filter(t => t && !t.startsWith('#')) : [], esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const n = terms.findIndex(t => new RegExp(`(?<![\\p{L}\\p{N}])${esc(t)}(?![\\p{L}\\p{N}])`, 'iu').test(prompt));
  return n < 0 ? null : `it contains term ${n + 1} from blocked-terms.txt`;
}
