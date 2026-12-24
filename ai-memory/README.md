# AI memory

Makes your past chats with all AI tools searchable for Claude, on your own Mac. Works with Claude Code and the Claude desktop app, not with the phone or web versions.

## Set up

On a Mac, `bash setup-mac.sh` in the folder above does all of this for you. Run it yourself in Terminal, because it asks questions and signs you in. By hand:

You need Node.js 22.13 or newer. From this folder:

```bash
npm install
npm run setup
```

This creates a folder "AI History" in your home folder, reads your Claude Code and Codex logs, and connects Claude Code and the desktop app. It keeps a copy of the desktop app's settings next to the original.

## Keep it current

Drop exports in `AI History/Personal`. They are read the next time Claude starts or searches. Duplicates are skipped, so you can always load a full new export. `My AI brain.html` in the same folder shows the same data as a brain; reload it after an import. To see it on your phone too, load that file in the AI brain page on claude.ai and choose **Show on my other devices**.

## Work accounts

Put work exports in `AI History/Work, dates only`, one folder per account, and only with the organisation's permission. The text, titles and answers are thrown away on reading; the tool, date and count remain. The export file itself still holds the text, so delete it once it has been read.

What you can still get from work chats:

- **How you use it:** ask Claude for your usage pattern, or run `node cli.mjs usage`. This needs only dates.
- **Prompts and decisions:** open a good work chat, paste the text of `AI History/Prompt for work Copilot.txt` as the last message, and check the answer yourself. Save it as a `.md` or `.txt` file in `AI History/Lessons`. A file is not read while it still has the part "CHECK BEFORE SAVING". Notes you edit or delete are updated in the history.

Follow the organisation's rules for taking notes out, also without names.

Claude Code and Codex logs can also hold work. Add those project folders to `skipFolders` in `settings.json` **before** the first setup, or set `logs` to `false`. The setting does not remove what was read before.

## When Claude's limit runs out

Claude cannot hand over once it has stopped, so you start the next tool yourself. In the project folder, run `ai-continue` (after `setup-mac.sh`) or `node <this folder>/cli.mjs continue`. It opens Codex, on your ChatGPT account, with the end of your latest Claude Code session there. Add `--show` to see what would be sent, without sending it. When your limit is back, ask Claude to look up the Codex session in your history and carry on.

## Privacy

- The database stays on this computer, readable only by your user account. It is not encrypted by itself, so keep FileVault on.
- Passages that Claude finds are sent to Claude as part of your conversation.
- Text with a likely password or key, or a term from `../ai-router/blocked-terms.txt`, is withheld from Claude. This cannot catch everything.

## Commands

| Command | What it does |
|---|---|
| `npm run status` | What is in the history, and which files had problems |
| `node cli.mjs usage` | When and how much you used each tool |
| `npm run sync` | Read new files now |
| `npm run sync -- --reread` | Forget all exports and read the folders again, after you moved or removed a file |
| `node cli.mjs search firewall besluit` | Search without Claude |
| `npm test` | Run the tests |

To erase everything, delete the folder "AI History", run `claude mcp remove --scope user ai-history`, and remove `ai-history` from the desktop app under Settings, Developer.
