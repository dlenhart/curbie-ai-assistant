# Pick Up Where I Left Off

Resume plan, rewritten 2026-11-29. Work through the steps in order, checking each one's current state before acting. Delete or rewrite this file once the steps are done.

## State on 2026-11-29

- **Phase 1-B (Claude Haiku 5.5 as the default model) is built on `main`, uncommitted.** The owner commits and pushes it. 616 tests in 62 suites; `/curbie-check` passes tests, typecheck, build and boot smoke. No real API call has been made yet: the tests script the model. The live check below is the first real test.
- Phases 1, 2 and 3 and the mascot (`d169a40`) are committed on `main`.
- Spec: `docs/superpowers/specs/2026-11-29-curbie-phase-1b-haiku-design.md`. Plan: `docs/superpowers/plans/2026-11-29-curbie-phase-1b-haiku.md`. Build notes: design §4.5 (request values, mapping, errors, stored model), §5.8 (key, data egress, refusals), §7.1 (open risks).

## Starting a session

1. `bash .claude/skills/curbie-check/check.sh` (or `/curbie-check`). Expect four `PASS` lines.
2. Plug in the `CURBIE_BRAIN` drive. Ollama is needed only for step 9 of the live check.

## Do first: get an Anthropic API key (owner, about 10 minutes)

The Console is separate from a claude.ai Pro subscription. API use is billed on its own. The same steps are in `installation.md` §1.5c.

1. Go to https://platform.claude.com and create a Console account, or sign in.
2. In the Console's billing settings, add a payment method and buy the minimum prepaid credit. Turn **auto-reload off**, so spend can't exceed what you bought. Estimate: about $1 a month for household use ($0.10 / $0.50 per million input / output tokens).
3. Optional: set a monthly spend limit in the Console's limits settings.
4. On the Console's API keys page, create a key used only by Curbie (name it `curbie`). Copy it straight away. It's shown once and starts with `sk-ant-`.
5. On the M1, put it in your shell profile in your home directory, never in a file inside the repo:
   ```bash
   echo 'export ANTHROPIC_API_KEY=sk-ant-...' >> ~/.zshrc
   source ~/.zshrc
   ```

## Do first: the Phase 1-B live check (plan Task 8)

Run everything from `server/` with the drive plugged in.

1. **Build.**
   ```bash
   cd server && npm run build
   ```
2. **No key refuses startup.** In a shell without the key:
   ```bash
   env -u ANTHROPIC_API_KEY CURBIE_DATA_DIR=/Volumes/CURBIE_BRAIN/curbie npm start
   ```
   Expect: startup refuses with a message naming `ANTHROPIC_API_KEY`.
3. **Start with the key.**
   ```bash
   CURBIE_DATA_DIR=/Volumes/CURBIE_BRAIN/curbie npm start
   ```
   Expect one warning in the log: `Stored model "qwen3:4b-instruct" isn't an anthropic model; using "claude-haiku-5-5" until Settings is saved.` Open http://127.0.0.1:3000/manage/settings. The model shows `claude-haiku-5-5`. Saving Settings once makes the warning go away on the next start.
4. **Contract questions and skills.** In chat, ask the Phase 1 contract questions, one calculation ("What's 15% of 340?") and the time ("What time is it?"). Expect:
   - answers with a Sourced badge and sources
   - "Don't know" where it should
   - a few seconds per reply (Qwen took 4–12 s)
5. **Recipe card.** Ask "What's the recipe for Texas sheet cake?", then "Double it". Expect the code-built card, then the scaled card.
6. **Inbox scan.** Drop a card photo in `/Volumes/CURBIE_BRAIN/curbie/inbox/` and press SCAN INBOX on Manage › Recipes. Expect a labelled draft to review.
7. **Wrong key.** Stop the server and restart it with `ANTHROPIC_API_KEY=sk-ant-wrong npm start` (plus `CURBIE_DATA_DIR`). Ask anything. Expect "The model isn't responding: …authentication…" in chat. The log names authentication, never the key.
8. **Diagnostic.** With the real key:
   ```bash
   node ../diagnostics/model-contract.diagnostic.js
   ```
   A run costs a few cents. Expect per-call timings and token counts (`input`, `output`, `cache_read`).
   **Look for tool calls written as text:** a `tools` call with empty `toolCalls`, whose `contentPreview` looks like a tool call (a function name, JSON arguments). If you see it, tell Claude. The docs' fix is one system-prompt line (design §7.1), not added yet.
9. **Ollama still works.**
   ```bash
   ../scripts/ollama-service.sh start
   CURBIE_MODEL_PROVIDER=ollama CURBIE_DATA_DIR=/Volumes/CURBIE_BRAIN/curbie npm start
   ```
   Expect it to behave as before Phase 1-B. If you saved Settings in step 3, the log warns that the stored `claude-haiku-5-5` isn't an ollama model. Stop Ollama before ejecting the drive (`../scripts/ollama-service.sh stop`).
10. **Spend.** Check the Console's usage page against the estimate: a chat is a few thousand input tokens, so a fraction of a cent.

**Known rough edges, not bugs:**
- **Boot scan calls the API.** If the inbox holds photos when Curbie starts, the background scan sends their OCR text to Anthropic straight away. When offline, each card shows a problem on Manage › Recipes. Refused or failed cards stay in the inbox and are sent again on the next scan. This is accepted (design §4.5, §5.8).
- **Running out of credit** comes back as an HTTP 400. Whether the chat cause actually says "credit" depends on the API's wording. Note what it says if you hit it.
- **`env -u`** in step 2 is just one way to start without the key; opening a new shell without the export also works.

## Then

1. **Commit and push** Phase 1-B (owner).
2. **Phase 3 manual check**, if it wasn't done before `b83aea9`. Follow the steps in `docs/superpowers/plans/2026-11-23-curbie-phase-3-recipes.md`: the inbox scan, review and approve, the chat recipe card, "double it", editing an approved recipe, and renaming a misnumbered photo. Run it now so the labelling goes through Haiku.
3. **`npm run dev`.** The script and `server/nest-cli.json` are in place, but the CLI isn't installed: run `cd server && npm install --save-dev --save-exact @nestjs/cli@11.0.24` (the install was blocked inside Claude Code). Remove the script and `nest-cli.json` instead if you'd rather not add the CLI.
4. **README header.** The mascot is now centred above a centred title. If it looks soft on GitHub, try `width="260"` (exactly half size).

## Next work

- **If the diagnostic shows tool calls written as text:** add the docs' system-prompt line (design §7.1). That's a core prompt change, so the owner signs off first.
- **Claude vision for recipe cards** instead of the Apple Vision helper. It drops the Swift helper, the `child_process` exception and the Mac requirement.
- The phase map in `docs/superpowers/plans/2026-10-01-curbie-phase-1-walking-skeleton.md`.

## Deferred

- **Sonnet 5.5 in the Claude model list.** It needs the server-side refusal fallback setting.
- **Streaming replies.** The reply is a structured JSON answer today.
- **Per-request model choice in Settings** (approach C). It waits until local model work resumes.
- **Phase 1-B review polish, all minor:**
  - rename `toModelUnavailableError` (it also passes non-SDK errors through)
  - an inline `{toolName, content}` type repeated in the mapper
  - a fail-fast guard on mapped message order
  - the scanner test could assert which card was saved
  - `HostedModelLoader`'s unused parameter
  - the diagnostic loads the SDK before `--help`, and prints `think` in anthropic mode
  - `ANTHROPIC_CUSTOM_HEADERS` can't be cleared through the SDK
  - `install.sh` still reads `CURBIE_MODEL` for its Ollama pull
  - "The model isn't responding" is the lead text even for a 400
- **Review findings left from Phase 3:**
  - Swift ordering of lines on the same row.
  - Keep the repository error's cause on `saveFailed`.
  - Report files stranded by a crash between the move and the save.
- **Manuals, PDFs, page citations, and the device catalog** (design §4.3.1).
- **Export recipes as `.md`.** **Recipe cards in the transcript** wait for the History page.
- **Ollama-only items, paused with the local model:**
  - the drive speed (USB 2)
  - the model staying in memory
  - a "loading model…" status
- **Reserve the M1's IP** in the router's DHCP settings (`installation.md` §1.5a). **Phone check of LAN access.**
- **OCR confidence threshold** (0.5; tune on real cards).
- **Remaining review polish:**
  - unit tables typed from `UNITS`
  - page model interfaces
  - `display: contents` accessibility
