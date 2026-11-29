# Pick Up Where I Left Off

Resume plan, rewritten 2026-11-29. Work through the steps in order, checking each one's current state before acting. Delete or rewrite this file once the steps are done.

## State on 2026-11-29

- **Phases 1, 2 and 3 (recipes) are committed on `main`** (Phase 3 is `b83aea9`). The old `phase-2-followups`, `phase-2-lan-settings-frame` and `phase-3-recipes` branches have no commits that aren't on `main`, and can be deleted locally. `origin/phase-2-lan-settings-frame` can go too.
- **Phase 1-B (Claude Haiku as the main model) is designed and planned, not built.** The owner is unhappy with Qwen's speed (4–12 s per reply) and chose Claude Haiku 5.5 through the Anthropic API, at about $1 a month for household use. Ollama stays in the code, paused behind `CURBIE_MODEL_PROVIDER=ollama`.
  - Spec: `docs/superpowers/specs/2026-11-29-curbie-phase-1b-haiku-design.md`
  - Plan (8 tasks): `docs/superpowers/plans/2026-11-29-curbie-phase-1b-haiku.md`
  - README already mentions Phase 1-B as next. CLAUDE.md, design.md and installation.md get updated in plan Task 7.
- **Not yet confirmed: whether the owner ran the Phase 3 manual check before committing.** If not, it's §3 below.

## Starting a session

1. `bash .claude/skills/curbie-check/check.sh` (or `/curbie-check`): tests, typecheck, build and a boot smoke test.
2. Only for Ollama work: plug in the drive, then `scripts/ollama-service.sh status` (and `start` if it's stopped).

## Plan

### 1. Before building Phase 1-B (owner)

1. Create an Anthropic Console account (platform.claude.com) and add a payment method. It's separate from the Pro subscription.
2. Buy the minimum prepaid credit, with auto-reload off. Optionally, set a monthly spend limit.
3. Create an API key used only by Curbie. Keep it out of the repo. It goes in `ANTHROPIC_API_KEY` on the M1.

The build itself doesn't need the key: the tests script the model. Only the live check (plan Task 8) does.

### 2. Build Phase 1-B

Run the plan with subagent-driven execution, as agreed on 2026-11-29. Then the owner runs the live check (Task 8), reviews the branch, and commits.

### 3. Phase 3 manual check, if it wasn't done before the commit

Follow the steps in the Phase 3 plan (`docs/superpowers/plans/2026-11-23-curbie-phase-3-recipes.md`): the inbox scan, review and approve, the chat recipe card, "double it", editing an approved recipe, and renaming a misnumbered photo. Run it after Phase 1-B so the labelling goes through Haiku.

### 4. Deferred

- **Claude vision for recipe cards** instead of the Apple Vision OCR helper. It would drop the Swift helper, the `child_process` exception, and the Mac requirement, so a cheap box (Pi 5, N100) could host Curbie.
- **Sonnet 5.5 in the Claude model list.** It needs the server-side refusal fallback setting.
- **Streaming replies.** The reply is a structured JSON answer today.
- **Per-request model choice in Settings** (approach C), when the local model work resumes.
- **Review findings left from Phase 3:**
  - Swift ordering of lines on the same row.
  - Keep the repository error's cause on `saveFailed`.
  - Report files left stranded by a crash between the move and the save.
  - The 512-token cap on labelling replies disappears with Haiku.
- **Manuals, PDFs, page citations, and the device catalog** (design §4.3.1).
- **Export recipes as `.md` files.** **Recipe cards in the transcript** wait for the History page.
- **Hardware.** Shelved: the M1 is enough once the model is hosted.
- **Ollama-only items, paused with the local model:**
  - The drive speed (USB 2).
  - The model staying in memory.
  - A "loading model…" status.
- **Reserve the M1's IP** in the router's DHCP settings (`installation.md` §1.5a). **Phone check of LAN access.**
- **OCR confidence threshold** (0.5; tune on real cards).
- **Remaining review polish:**
  - Unit tables typed from `UNITS`.
  - Page model interfaces.
  - `display: contents` accessibility.
  - More tests.
- **Time Machine.** The backup drives haven't been connected since about 2026-08-01.
