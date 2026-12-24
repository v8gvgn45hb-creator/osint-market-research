# AI memory

Makes your past chats with all AI tools searchable for Claude, on your own Mac. Works with Claude Code and the Claude desktop app, not with the phone or web versions.

## Set up

You need Node.js 22.13 or newer. From this folder:

```bash
npm install
npm run setup
```

This creates a folder "AI History" in your home folder, reads your Claude Code and Codex logs, and connects Claude Code and the desktop app. It keeps a copy of the desktop app's settings next to the original.

## Keep it current

Drop exports in `AI History/Personal`. They are read the next time Claude starts or searches. Duplicates are skipped, so you can always load a full new export. `My AI brain.html` in the same folder shows the same data as a brain; reload it after an import.

## Work accounts

Put work exports in `AI History/Work, dates only`, one folder per account, and only with the organisation's permission. The text, titles and answers are thrown away on reading; the tool, date and count remain. The export file itself still holds the text, so delete it once it has been read.

Claude Code and Codex logs can also hold work. Add those project folders to `skipFolders` in `settings.json` **before** the first setup, or set `logs` to `false`. The setting does not remove what was read before.

## Privacy

- The database stays on this computer, readable only by your user account. It is not encrypted by itself, so keep FileVault on.
- Passages that Claude finds are sent to Claude as part of your conversation.
- Text with a likely password or key, or a term from `../ai-router/blocked-terms.txt`, is withheld from Claude. This cannot catch everything.

## Commands

| Command | What it does |
|---|---|
| `npm run status` | What is in the history, and which files had problems |
| `npm run sync` | Read new files now |
| `npm run sync -- --reread` | Forget all exports and read the folders again, after you moved or removed a file |
| `node cli.mjs search firewall besluit` | Search without Claude |
| `npm test` | Run the tests |

To erase everything, delete the folder "AI History", then run `claude mcp remove --scope user ai-history`.
