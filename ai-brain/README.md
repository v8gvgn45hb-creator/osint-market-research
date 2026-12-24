# AI brain

One 3D shape made of your AI chats. Every dot is a prompt you wrote or a file. The same dots turn into a DNA helix, a galaxy and a black hole.

Open `index.html` in a browser and choose **Load my chats**. It opens with sample data. Files are read in the browser. On claude.ai you can choose **Show on my other devices**, which stores a copy in your own private storage there, with or without titles and text; accounts whose name starts with Work are always stored without. Nothing else is uploaded; when opened from disk, the page also blocks its own network requests. The three.js library and the font come from the internet.

| Source | What to load |
|---|---|
| Claude, ChatGPT | The export zip from the privacy or data settings |
| Gemini | Google Takeout zip: My Activity, format JSON, Gemini Apps only |
| Copilot | The activity history CSV |
| Claude Code, Codex | The folder `~/.claude/projects` or `~/.codex/sessions` |
| Any files | A folder. Only names and dates are read |

Chats from a work account belong to that organisation. Get permission before exporting, and tick "Leave the text out". With more than one account for the same tool, load each separately and give it a name: it then gets its own region and colour.

**This repository is public. Never commit an export.** `.gitignore` blocks the usual file names, but check before you push.

## Change it

Edit the parts in `tools/`, then run `node tools/build.mjs`. Test the readers with `node --test tools/readers.test.mjs`. `node tools/grow-folds.mjs` regrows the folds of the cortex, which are simulated, not taken from a scan.
