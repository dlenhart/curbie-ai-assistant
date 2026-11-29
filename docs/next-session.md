# Pick Up Where I Left Off

Resume plan, rewritten 2026-11-29 (end of Session 10). Start with `/curbie-start`: it checks this file against git before you trust it.

## State on 2026-11-29

- **Phase 1-B (Claude Haiku 5.5 as the default model) is committed on `main` (`c6abf7d`).** No real API call has been made yet: the tests script the model. The live check below is the first real test.
- **Session 10's work is uncommitted on `main`:** the Phase 1-B review polish, the developer tooling (`/curbie-start`, `/curbie-check --red`/`--quick`, `/curbie-docsync`, `docs/review-findings.md`), the `@nestjs/cli` install, and the Session 9 and 10 dev-log entries. 624 tests in 62 suites; all six `/curbie-check` lines pass.
- Phases 1, 2 and 3 and the mascot (`d169a40`) are committed on `main`.

## Starting a session

1. `/curbie-start`. Fix any `DRIFT` it reports, then let it run the full `/curbie-check` (six `PASS` lines).
2. Check what's available: the API key (`[ -n "$ANTHROPIC_API_KEY" ]`), the `CURBIE_BRAIN` drive, and Ollama (needed only for step 9 of the live check).

## Do first: commit Session 10 (owner)

Review the uncommitted diff and commit it. `server/package.json` and the lockfile gain `@nestjs/cli@11.0.24`. Try `npm run dev` once from `server/`, with `ANTHROPIC_API_KEY` and `CURBIE_DATA_DIR` set: it should rebuild and restart on save.

## Do first: get an Anthropic API key (owner, about 10 minutes)

The Console is separate from a claude.ai Pro subscription. Its billing isn't in claude.ai's settings, and API use is billed on its own. The same steps are in `installation.md` §1.5c.

1. Go to https://platform.claude.com and sign in or create a Console account. It may ask you to create an organization; any name is fine.
2. In the Console's Billing settings, add a payment method and buy the minimum prepaid credit. Turn **auto-reload off**, so spend can't exceed what you bought. Estimate: about $1 a month for household use.
3. Optional: set a monthly cap at https://platform.claude.com/settings/spend-limits.
4. At https://platform.claude.com/settings/keys, create a key used only by Curbie (name it `curbie`). Copy it straight away: it's shown once and starts with `sk-ant-`.
5. On the M1, add it to your shell profile in your home directory, never to a file inside the repo:
   ```bash
   echo 'export ANTHROPIC_API_KEY=sk-ant-...' >> ~/.zshrc && source ~/.zshrc
   ```

## Do first: the Phase 1-B live check (plan Task 8)

Run everything from `server/` with the drive plugged in. Step 9 (Ollama) needs no key and can go first.

1. **Build:** `cd server && npm run build`
2. **No key refuses startup:**
   ```bash
   env -u ANTHROPIC_API_KEY CURBIE_DATA_DIR=/Volumes/CURBIE_BRAIN/curbie npm start
   ```
   Expect: startup refuses with a message naming `ANTHROPIC_API_KEY`.
3. **Start with the key:**
   ```bash
   CURBIE_DATA_DIR=/Volumes/CURBIE_BRAIN/curbie npm start
   ```
   Expect one warning in the log: `Stored model "qwen3:4b-instruct" isn't an anthropic model; using "claude-haiku-5-5" until Settings is saved.` Open http://127.0.0.1:3000/manage/settings: the model shows `claude-haiku-5-5`. Save once, and the warning is gone on the next start.
4. **Contract questions and skills.** In chat, ask the Phase 1 contract questions, "What's 15% of 340?" and "What time is it?". Expect:
   - answers with a Sourced badge and sources
   - "Don't know" where it should
   - a few seconds per reply (Qwen took 4–12 s)
5. **Recipe card.** Ask "What's the recipe for Texas sheet cake?", then "Double it". Expect the code-built card, then the scaled card.
6. **Inbox scan.** Drop a card photo in `/Volumes/CURBIE_BRAIN/curbie/inbox/` and press SCAN INBOX on Manage › Recipes. Expect a labelled draft to review.
7. **Wrong key.** Restart with `ANTHROPIC_API_KEY=sk-ant-wrong` (plus `CURBIE_DATA_DIR`) and ask anything. Expect in chat: "Curbie couldn't get an answer from the model: the Anthropic API rejected the API key (HTTP 401, authentication failed)." The log names authentication, never the key.
8. **Diagnostic** (with the real key; a run costs a few cents):
   ```bash
   node ../diagnostics/model-contract.diagnostic.js
   ```
   Expect per-call timings and token counts (`inputTokens`, `outputTokens`, `cacheReadInputTokens`). **Look for tool calls written as text:** a `tools` call with empty `toolCalls` whose `contentPreview` looks like a tool call (a function name, JSON arguments). If you see one, tell Claude. The fix is one system-prompt line (design §7.1), not added yet.
9. **Ollama still works:**
   ```bash
   ../scripts/ollama-service.sh start
   CURBIE_MODEL_PROVIDER=ollama CURBIE_DATA_DIR=/Volumes/CURBIE_BRAIN/curbie npm start
   ```
   Expect it to behave as it did before Phase 1-B. If you saved Settings in step 3, the log warns that the stored `claude-haiku-5-5` isn't an ollama model. Stop Ollama before ejecting the drive: `../scripts/ollama-service.sh stop`.
10. **Spend.** Compare the Console's usage page with the estimate: a chat is a few thousand input tokens, a fraction of a cent.

**Known rough edges, not bugs:**
- **The boot scan calls the API.** If the inbox holds photos when Curbie starts, the background scan sends their OCR text to Anthropic straight away. When offline, each card shows a problem on Manage › Recipes, and refused or failed cards stay in the inbox for the next scan (design §4.5, §5.8).
- **Running out of credit** comes back as an HTTP 400. Whether the chat message says "credit" depends on the API's wording. Note what it says if you hit it.
- **Startup refuses while `ANTHROPIC_CUSTOM_HEADERS` is set** in anthropic mode (design §5.8). If a Claude Code gateway setup exports it in your shell, unset it for Curbie.

## Then

1. **Phase 3 manual check**, if it wasn't done before `b83aea9`. Follow `docs/superpowers/plans/2026-11-23-curbie-phase-3-recipes.md`: the inbox scan, review and approve, the chat recipe card, "double it", editing an approved recipe, and renaming a misnumbered photo. Run it with the key, so the labelling goes through Haiku, and tune the OCR threshold while you're there (`docs/review-findings.md`).
2. **README header.** If the centred mascot looks soft on GitHub, try `width="260"` (exactly half size).

## Next work

- **If the diagnostic shows tool calls written as text:** add the system-prompt line from design §7.1. It's a core prompt change, so the owner signs off first.
- **Claude vision for recipe cards** instead of the Apple Vision helper. It drops the Swift helper, the `child_process` exception and the Mac requirement. Brainstorm and spec first.
- The phase map in `docs/superpowers/plans/2026-10-01-curbie-phase-1-walking-skeleton.md`.
- Use the session loop on every round: `check.sh --red` after writing tests, `--quick` after each edit, `docsync.js` and the full `check.sh` at the end of the round.

## Deferred

- **Review findings:** 8 entries, each with location, impact and proposed fix, in `docs/review-findings.md`.
- **Sonnet 5.5 in the Claude model list.** It needs the server-side refusal fallback setting.
- **Streaming replies.** The reply is a structured JSON answer today.
- **Per-request model choice in Settings** (approach C). It waits until local model work resumes.
- **Manuals, PDFs, page citations, and the device catalog** (design §4.3.1).
- **Export recipes as `.md`.** **Recipe cards in the transcript** wait for the History page.
- **Ollama-only items, paused with the local model:**
  - the drive speed (USB 2)
  - the model staying in memory
  - a "loading model…" status
- **Reserve the M1's IP** in the router's DHCP settings (`installation.md` §1.5a). **Phone check of LAN access.**
