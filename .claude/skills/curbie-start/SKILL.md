---
name: curbie-start
description: Use at the start of every Curbie working session, when the owner says "pick up where I left off", "I'm back", or otherwise resumes work, and before trusting what CLAUDE.md Status or docs/next-session.md say about commits, uncommitted work or installs.
---

# curbie-start

The state docs are written at the end of a session. The owner then commits, pushes and installs things between sessions, so the docs go stale. Check them against the repo before acting on them.

## Steps

1. **State check:**
   ```bash
   node .claude/skills/curbie-start/state.js
   ```
   It prints the branch, `HEAD`, uncommitted paths, the last dev-log entry and the count of open review findings. It flags:
   - `DRIFT`: a commit named in the docs that doesn't exist or isn't on this branch; "uncommitted" claims when the tree is clean; "npm install X" steps for packages already in `server/package.json`.
   - `CLAIM`: "uncommitted" claims while the tree is dirty. Compare each one with the printed path list, because the owner may have committed part of the work.
2. **Fix every `DRIFT` line, and every `CLAIM` that doesn't match**, in `CLAUDE.md` Status and `docs/next-session.md`, before any other work. Rerun until it reports `PASS`.
3. **Baseline:** `bash .claude/skills/curbie-check/check.sh`. A green full run records the test count that later runs compare against.
4. **Read `docs/next-session.md`** and check what's physically available, without printing any secrets:
   - `[ -n "$ANTHROPIC_API_KEY" ]`
   - `[ -d /Volumes/CURBIE_BRAIN/curbie ]`
   - `bash scripts/ollama-service.sh status`
5. **Report to the owner:**
   - the check summary lines
   - any docs you corrected
   - what's blocked, and on what (key, drive, Ollama)
   - the next step from `docs/next-session.md`, with its exact commands

## The edit loop this session should follow

| Moment | Run |
|---|---|
| After writing new or changed tests | `bash .claude/skills/curbie-check/check.sh --red` |
| After each edit | `bash .claude/skills/curbie-check/check.sh --quick` |
| End of a round of edits | `node .claude/skills/curbie-docsync/docsync.js`, then `bash .claude/skills/curbie-check/check.sh` |
| End of the session | `/curbie-wrap` |
