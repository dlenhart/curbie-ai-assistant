---
name: curbie-check
description: Use before saying any Curbie change is done, at the end of every plan task, before handing work to the owner, after writing new tests (to confirm they fail first), and in the inner edit loop. Covers the Jest suite with the architecture rules, typecheck, build, script linting, flaky-test detection, test-count drops, and a clean-environment boot smoke.
---

# curbie-check

One script, three modes. Run from anywhere in the repo.

| When | Command | What it proves |
|---|---|---|
| After writing new or changed tests, before the fix | `bash .claude/skills/curbie-check/check.sh --red` | Every new test fails against the last commit |
| Inner loop, after each edit | `bash .claude/skills/curbie-check/check.sh --quick` | Scripts lint, tests related to changed files pass, typecheck passes |
| Before calling anything done | `bash .claude/skills/curbie-check/check.sh` | The full gate |

## Full gate, in order

1. **scripts:** `bash -n` and `shellcheck --severity=warning` on `scripts/*.sh` and `.claude/skills/*/*.sh`, and `node --check` on `diagnostics/*.js` and skill `.js` files.
2. **tests:** the full Jest suite, including `architecture.spec.ts` (core purity, no comments, constants only in `constants.ts`, role files, only the OCR invoker may spawn processes).
   - Failing files are rerun once. If they pass on the rerun, the line reads `FLAKY` with the test name and how many times it has been seen (`.state/flaky.log`). `FLAKY` doesn't fail the gate.
   - The test count is compared with the last green full run (`.state/test-count`). A drop fails unless `CURBIE_CHECK_ALLOW_FEWER_TESTS=1` is set because tests were deliberately removed.
3. **typecheck**, then **build**.
4. **diagnostic --help** and the **boot smoke**, both under `env -i` (only `PATH`, `HOME`, `TMPDIR`), so the developer's shell (`ANTHROPIC_*`, `CURBIE_*`) can't make them pass or fail. The boot smoke starts `dist/main.js` on port 3917 (`CURBIE_CHECK_PORT`) with a throwaway data folder, checks `/`, `/manage` and `/manage/recipes`, then cleans up. It needs no Ollama, no real key and no `CURBIE_BRAIN`.

## `--red`

It builds a throwaway git worktree at `HEAD` and leaves the working tree alone. It runs the changed and new `*.spec.ts` files there, against the committed code.
- `RED`: the test fails at `HEAD`. This is what you want.
- `NOT RED`: a new or renamed test already passes at `HEAD`. It exits 1. Each one needs either a stronger assertion or a stated reason, such as pinning a boundary of the new behaviour. Put the reason in the report to the owner.
- A suite that doesn't compile against `HEAD` counts as `RED`, and its TypeScript error is shown. If that error is a missing test helper rather than the code under test, the test hasn't been proven red yet.
- Limitation: a test that keeps its name but gets a stronger assertion isn't listed.

## How to report

- Quote the summary lines verbatim. Don't claim a change is done unless every line is `PASS`, apart from any `FLAKY` lines.
- Name every `FLAKY` line to the owner. A test seen twice in `flaky.log` gets fixed before new work.
- On a `FAIL`, read the named log and fix the cause before rerunning. Never weaken or skip a check to get a pass.
- `--quick` isn't the gate.
- The boot smoke doesn't replace the owner's manual browser check in `docs/next-session.md`.
