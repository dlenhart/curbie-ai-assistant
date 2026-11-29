# Review Findings Ledger

Review findings that were consciously deferred instead of fixed. One entry per finding, in this shape:

```
### <short title>
- **Where:** `path/to/file.ts:line` (or the area)
- **Found:** <phase or session, date>
- **What's wrong:** the defect, concretely
- **Why it matters:** the failure it causes, or why it's only style
- **Proposed fix:** what to change
```

Delete an entry when it's fixed, and name it in that session's dev-log entry. `/curbie-docsync` covers adding entries.

## Phase 3 (recipes)

### Swift line ordering on the same row
- **Where:** `ocr/curbie-ocr.swift:57` (the `observations.sorted` comparator)
- **Found:** Phase 3 final review, 2026-11-23
- **What's wrong:** recognized lines are sorted top to bottom by position. Two fragments on the same visual row whose tops differ slightly can come out in the wrong left-to-right order.
- **Why it matters:** an ingredient's quantity and name could be split or swapped before labelling. The size of the row tolerance needs real cards.
- **Proposed fix:** group observations whose vertical midpoints fall within a tolerance into one row, then sort each row by x. Tune the tolerance on real card photos.

### `saveFailed` drops the repository error's cause
- **Where:** `server/src/core/recipes/recipe-inbox.scanner.ts:94`
- **Found:** Phase 3 final review, 2026-11-23
- **What's wrong:** when saving a draft throws, the scanner reports `SCAN_PROBLEM_MESSAGES.saveFailed` and the original error is lost.
- **Why it matters:** a disk-full or constraint error gives no clue in the scan report or the log.
- **Proposed fix:** log the caught error, or keep it as the cause, before returning the problem line. The user-facing text stays the same.

### Files stranded by a crash between the move and the save
- **Where:** `server/src/core/recipes/recipe-inbox.scanner.ts` (the move-then-save sequence)
- **Found:** Phase 3 final review, 2026-11-23
- **What's wrong:** if the process dies after the photos move out of the inbox but before the recipe row is saved, the photos sit in `originals/recipes` with no recipe pointing at them, and nothing reports it.
- **Why it matters:** rare, but the photos silently drop out of the workflow.
- **Proposed fix:** on scan start, list files in `originals/recipes` that no recipe references and report them on Manage › Recipes.

### OCR confidence threshold untuned
- **Where:** `server/src/constants.ts` (`OCR_LOW_CONFIDENCE_THRESHOLD = 0.5`)
- **Found:** Phase 3 design, 2026-11-23 (design §8)
- **What's wrong:** the threshold was picked without real cards.
- **Why it matters:** set too high, good lines get flagged; set too low, misreads pass silently.
- **Proposed fix:** tune it during the Phase 3 manual check on real card photos.

## Phase 2 polish (minor)

### Unit tables not typed from `UNITS`
- **Where:** `server/src/constants.ts:194` and `:199` (`UNIT_DESCRIPTIONS`, `UNIT_LABELS`)
- **Found:** Phase 2 review, 2026-11-23
- **What's wrong:** both tables are typed `Record<'imperial' | 'metric', string>`, which repeats the union instead of deriving it from `UNITS` (line 142).
- **Why it matters:** style and safety. A unit added to `UNITS` wouldn't force an entry in either table.
- **Proposed fix:** type them as `Record<(typeof UNITS)[number], string>`, or use the existing units type if there is one.

### Page model interfaces
- **Where:** the page controllers in `server/src/adapters/web/` (`*-page.controller.ts`, `recipe-view.controller.ts`)
- **Found:** Phase 2 review, 2026-11-23
- **What's wrong:** some page render locals are inline object types rather than named interfaces in `interfaces/`.
- **Why it matters:** style. It goes against the role-file convention.
- **Proposed fix:** give each page model a named interface.

### `display: contents` on the Settings form
- **Where:** `server/public/curbie.css:594` (`.settings-form { display: contents; }`)
- **Found:** Phase 2 review, 2026-11-23
- **What's wrong:** `display: contents` has a history of dropping element semantics in some browsers' accessibility trees.
- **Why it matters:** screen readers may not announce the form. Low risk on current Safari and Chrome.
- **Proposed fix:** check with VoiceOver. If the form isn't announced, restructure the grid so the form is a real box.

## Session 10 (2026-11-29)

### SQLite repository contract test failed once
- **Where:** `server/src/core/testing/recipe-repository.contract.ts:50` ("create refuses a duplicate id or photo hash"), run through `SqliteRecipeRepository`
- **Found:** Session 10, 2026-11-29, in one full `npx jest` run during the Phase 1-B polish; it passed on every run after
- **What's wrong:** cause unknown. The test is synchronous, so the suspects are shared state between Jest workers (a database file or temp directory reused across suites) or a write left over from a previous test in the same repository instance.
- **Why it matters:** a red gate that clears itself on rerun teaches everyone to ignore red. `/curbie-check` now reports a repeat as `FLAKY` in `.claude/skills/curbie-check/.state/flaky.log`.
- **Proposed fix:** if it shows up in `flaky.log` again, run the SQLite repository spec alone in a loop (`npx jest sqlite-recipe --runInBand` and in parallel), check how each test gets its database (a unique path or `:memory:`), and make every test start from a fresh database.
