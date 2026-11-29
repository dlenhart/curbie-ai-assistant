---
name: curbie-docsync
description: Use after any round of Curbie code edits and before handing work to the owner, whenever user-facing strings, error messages, identifiers, env vars or config changed, and whenever a review finding is deferred instead of fixed. Catches docs that still quote removed wording or names, and env vars missing from installation.md.
---

# curbie-docsync

## 1. Scan for stale docs

```bash
node .claude/skills/curbie-docsync/docsync.js [base-ref]
```

`base-ref` defaults to `HEAD`, which covers the uncommitted work. Pass a commit to check a whole branch, for example `main` or `c6abf7d`.

It compares code changes (`server/src`, `server/views`, `server/public`, `scripts`, `diagnostics`, `skills`; specs excluded) with `README.md`, `CLAUDE.md`, `docs/*.md` (not `dev-log.md`, not `docs/superpowers/`) and every `.claude/skills/*/SKILL.md`.

| Line | Meaning | Action |
|---|---|---|
| `STALE "<phrase>"` | A string literal was removed from the code and no longer appears anywhere in the code, but a doc still quotes it. The phrase without its first word is checked too, so a doc that drops a leading "The" still matches. | Update the doc to the new wording, or state why the old wording is still right (for example, a historical note). |
| `STALE <Identifier>` | A declared name disappeared from the code but a doc still names it. | Rename it in the doc, or delete the line if it described the removed thing. |
| `UNDOCUMENTED <VAR>` | A `CURBIE_*`, `ANTHROPIC_*` or `OLLAMA_*` literal was added to the code but isn't in `docs/installation.md`. | Add a row to the configuration table there. |

Exit 0 means `PASS`. Exit 1 means it has findings. Treat findings as part of the change: fix them before reporting done.

What the scan can't see, so check it by reading: a design § whose decision changed while its wording didn't. For each behaviour change in the diff, open the design § it belongs to (CLAUDE.md "Source of truth") and confirm it still describes the code.

## 2. Record deferred findings in the ledger

Every review finding that isn't fixed in this round goes into `docs/review-findings.md`, using the entry shape at the top of that file. Each entry has a location, what's wrong, why it matters and the proposed fix. Write enough that someone with none of this session's context can fix it. When one is fixed, delete its entry and name it in the dev log. `docs/next-session.md` points to the ledger instead of restating it.
