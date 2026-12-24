# AI router

An MCP server that lets Claude Code ask other models and compare their answers. Claude stays in charge and decides when to ask, following `routing.md`.

## Set up

On a Mac, `bash setup-mac.sh` in the folder above does all of this for you. Run it yourself in Terminal, because it asks questions and signs you in. By hand:

1. Install, from this folder: `npm install`
2. Connect at least one model:
   - **ChatGPT:** `npm install -g @openai/codex`, then `codex login` with your ChatGPT account. Or set `OPENAI_API_KEY`.
   - **Gemini:** set `GEMINI_API_KEY`, from aistudio.google.com.
   - **GitHub Copilot:** `npm install -g @github/copilot`, then `copilot login`. This is not Microsoft 365 Copilot. On Windows, use WSL.
   - **Others:** copy `providers.example.json` to `providers.json`. Any service with the OpenAI chat format works, including Ollama on your own computer.
3. Copy `blocked-terms.example.txt` to `blocked-terms.txt` and list client and project names.
4. Add it to Claude Code: `claude mcp add --scope user ai-router -- node "$PWD/server.mjs"`

Then ask Claude Code: "List the models you can ask" or "Compare ChatGPT and Gemini on this decision".

## What to know

- Prompts go to the provider you ask, under that account's data terms.
- The guard refuses prompts with likely passwords, keys or your blocked terms. It cannot recognise everything confidential.
- Defaults are `gpt-6.2-sol` (API key only) and `gemini-pro-latest`. Change them with `OPENAI_MODEL` and `GEMINI_MODEL`.
- Test with `npm test`.
