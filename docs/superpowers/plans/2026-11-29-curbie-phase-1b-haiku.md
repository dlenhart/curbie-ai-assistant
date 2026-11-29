# Curbie Phase 1-B: Haiku as the Main Model — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make `claude-haiku-5-5` through the Anthropic API Curbie's default model for every model call. Keep the Ollama path working behind `CURBIE_MODEL_PROVIDER=ollama`.

**Architecture:** A new `AnthropicModelAdapter` implements the existing `ModelPort`. A factory in `adapters/model/` builds either the Anthropic set (adapter, fixed Claude catalog, no-op loader) or today's Ollama set, depending on the config's provider. A pure `ProviderModelPolicy` in core keeps a stored model name from one provider from reaching the other.

**Tech Stack:** NestJS, TypeScript, Jest, `@anthropic-ai/sdk` (new, pinned exactly), better-sqlite3.

**Spec:** `docs/superpowers/specs/2026-11-29-curbie-phase-1b-haiku-design.md`

## Global Constraints

- Project rules in `CLAUDE.md` apply to every task:
  - No comments anywhere: TS, JS, CSS, hbs, shell or config.
  - One declaration per file, in a role folder, with a role suffix. Specs mirror their files.
  - All constants go in `server/src/constants.ts`.
  - Write the failing test first.
  - **Never run `git commit`.** Each task ends with a full test run as its checkpoint.
- `@anthropic-ai/sdk` is imported only under `server/src/adapters/model/` and in `diagnostics/`. Core stays IO-free; the architecture test enforces it.
- Take SDK types and calls from the installed SDK's own types and README, not from memory. Use the SDK's exported types (`Anthropic.MessageCreateParamsNonStreaming`, `Anthropic.Message` and so on) instead of redefining them.
- Model ID: `claude-haiku-5-5`, exactly, with no date suffix.
- Request values: `max_tokens` 4096, timeout 30 000 ms, SDK `maxRetries` 2, `thinking: {type: "disabled"}`, `output_config.effort: "low"`, `tool_choice` auto. No `temperature`, `top_p` or `top_k`. No server-side tools.
- No network calls at startup.
- The API key never appears in logs, errors, SQLite or rendered pages.
- Checkpoint after each task, run from `server/`: `npm test && npm run typecheck`. Task 5 onward also runs `bash ../.claude/skills/curbie-check/check.sh`.

## Review Focus

1. **A stored `qwen3:4b-instruct` in SQLite on the first boot in `anthropic` mode.** Chat must use `claude-haiku-5-5`, not send the Qwen name to Anthropic, and log one line. Covered in Task 2.
2. **A rejected finalize answer.** The rejection notice comes right after an assistant message. The adapter must send it as a user turn, never as a system message after an assistant turn, which the API rejects. Covered in Task 4.
3. **Several tool calls in one round.** Every `tool_result` has to pair with its `tool_use` id, in one user message, in order. Covered in Task 4.
4. **A bad key, an exhausted balance, or no internet.** The chat shows "The model isn't responding: …" with a cause that names authentication, credit or connection, and never the key. Covered in Task 4.
5. **A refusal during a recipe scan.** That card gets a problem listed, and the other cards still finish. Covered in Task 3.

---

### Task 1: Provider configuration

**Files:**
- Create: `server/src/core/model/types/model-provider.type.ts`
- Modify: `server/src/constants.ts`, `server/src/infrastructure/config/curbie-config.parser.ts`, `server/src/infrastructure/config/interfaces/curbie-config.interface.ts`
- Test: `server/src/infrastructure/config/curbie-config.parser.spec.ts`

**Interfaces:**
- Produces:
  - `type ModelProvider = 'anthropic' | 'ollama'`
  - New `CurbieConfig` fields: `modelProvider: ModelProvider` and `anthropicApiKey: string | undefined`.
  - Constants:
    - `MODEL_PROVIDERS = ['anthropic', 'ollama'] as const`
    - `DEFAULT_MODEL_PROVIDER = 'anthropic'`
    - `CLAUDE_MODEL_NAMES = ['claude-haiku-5-5'] as const`
    - `DEFAULT_ANTHROPIC_MODEL_NAME = 'claude-haiku-5-5'`
    - Rename `DEFAULT_MODEL_NAME` to `DEFAULT_OLLAMA_MODEL_NAME` and update every reference.

- [ ] **Step 1: Write the failing tests** in `curbie-config.parser.spec.ts`:
  - `defaults to the anthropic provider with claude-haiku-5-5`: `{CURBIE_DATA_DIR, ANTHROPIC_API_KEY: 'k'}` gives `modelProvider 'anthropic'`, `modelName 'claude-haiku-5-5'` and `anthropicApiKey 'k'`.
  - `refuses anthropic without ANTHROPIC_API_KEY`: throws `InvalidConfigurationError` whose message contains `ANTHROPIC_API_KEY`. An empty or whitespace-only value counts as missing.
  - `refuses an unknown provider`: `CURBIE_MODEL_PROVIDER=openai` throws, and the message lists `anthropic` and `ollama`.
  - `refuses a CURBIE_MODEL outside the Claude list in anthropic mode`: `CURBIE_MODEL=qwen3:4b-instruct` throws, and the message names `CURBIE_MODEL`.
  - `uses qwen3:4b-instruct and needs no key in ollama mode`: `CURBIE_MODEL_PROVIDER=ollama` with no key gives `modelName 'qwen3:4b-instruct'` and `anthropicApiKey undefined`.
  - `never puts the key in an error message`: with `ANTHROPIC_API_KEY=sk-secret` and a bad `CURBIE_MODEL`, the message doesn't contain `sk-secret`.
  - Update the existing tests that build a config with no key so they pass `ANTHROPIC_API_KEY` or `CURBIE_MODEL_PROVIDER=ollama`.
- [ ] **Step 2: Run** `npx jest src/infrastructure/config`. Expected: the new tests FAIL.
- [ ] **Step 3: Implement** the parsing in `parseConfig`. The provider is read first. The default model depends on the provider. In `anthropic` mode the key is required and `modelName` must be in `CLAUDE_MODEL_NAMES`.
- [ ] **Step 4: Run** `npx jest src/infrastructure/config`. Expected: PASS.
- [ ] **Step 5: Checkpoint.** `npm test && npm run typecheck`. Fix any spec that builds a `CurbieConfig` by hand, such as integration tests, by adding the two fields.

### Task 2: Provider model policy and Settings

**Files:**
- Create: `server/src/core/model/provider-model.policy.ts`
- Test: `server/src/core/model/provider-model.policy.spec.ts`
- Modify:
  - `server/src/core/settings/household-settings.service.ts`
  - `server/src/core/settings/interfaces/household-settings-service-dependencies.interface.ts`
  - `server/src/constants.ts` (`SETTINGS_FIELD_ERRORS`)
  - `server/views/settings.hbs:13`
  - `server/src/app.module.ts` (the `SETTINGS` provider only)
- Test: `server/src/core/settings/household-settings.service.spec.ts`

**Interfaces:**
- Consumes: `ModelProvider` and `CLAUDE_MODEL_NAMES` from Task 1.
- Produces:
  - `class ProviderModelPolicy { constructor(provider: ModelProvider); belongsToProvider(modelName: string): boolean }`
  - A new required `HouseholdSettingsServiceDependencies.modelPolicy: ProviderModelPolicy`.
  - `HouseholdSettingsService.ignoredStoredModelName(): string | undefined`

- [ ] **Step 1: Write the failing policy tests.**
  - `anthropic` accepts `claude-haiku-5-5` and rejects `qwen3:4b-instruct` and `''`.
  - `ollama` accepts `qwen3:4b-instruct` and rejects `claude-haiku-5-5` and `''`.
- [ ] **Step 2: Write the failing settings tests.**
  - `uses the provider default when the stored model belongs to the other provider`: the repository stores `qwen3:4b-instruct`, the policy is `anthropic`, and the defaults' `modelName` is `claude-haiku-5-5`. `current().modelName` is `claude-haiku-5-5`, `readForEditing().fieldErrors` has no `modelName`, and `ignoredStoredModelName()` is `'qwen3:4b-instruct'`.
  - The same in reverse: a stored `claude-haiku-5-5` with the `ollama` policy gives the Ollama default.
  - `does not overwrite the stored model on read`: after `current()`, the repository still holds `qwen3:4b-instruct`.
  - `ignoredStoredModelName is undefined when the stored model belongs`.
- [ ] **Step 3: Run** `npx jest src/core/model src/core/settings`. Expected: FAIL.
- [ ] **Step 4: Implement.** In `readForEditing`, a stored `modelName` that fails `modelPolicy.belongsToProvider` is treated as unset. It does not become a field error, because `current()` throws on field errors and that would break chat.
  - Reword `SETTINGS_FIELD_ERRORS.modelNotInstalled` to `"That model isn't available."`.
  - Reword `modelCatalogUnavailable` to `"Couldn't reach the model service to check which models are available, so the model wasn't changed."`.
  - Reword the `settings.hbs` hint to `Couldn't reach the model service, so only the current model is listed.`.
  - In `app.module.ts`, pass `modelPolicy: new ProviderModelPolicy(config.modelProvider)`. Pick the defaults' `modelName` from `config.modelName`, which Task 1 already resolved per provider.
- [ ] **Step 5: Run** the same Jest paths. Expected: PASS. Then run the checkpoint.

### Task 3: Refusals

**Files:**
- Create: `server/src/core/model/errors/model-refused.error.ts`
- Modify:
  - `server/src/adapters/web/chat.gateway.ts:41-48`
  - `server/src/core/recipes/recipe-inbox.scanner.ts:113-118`
  - `server/src/constants.ts`
- Test: `server/src/adapters/web/chat.gateway.spec.ts`, `server/src/core/recipes/recipe-inbox.scanner.spec.ts`

**Interfaces:**
- Produces:
  - `class ModelRefusedError extends Error`, with `name = 'ModelRefusedError'`.
  - Constant `CHAT_ERROR_MESSAGES.modelRefused = "Curbie can't help with that one."`. Create the object if it doesn't exist; otherwise add to the existing chat message constants.
  - `SCAN_PROBLEM_MESSAGES.modelRefused = 'The model declined to read this card.'`

- [ ] **Step 1: Write the failing tests.**
  - Gateway: when the orchestrator throws `ModelRefusedError`, the reply is `{event: 'chat_error', data: {message: "Curbie can't help with that one."}}`.
  - Scanner: with a scripted model that throws `ModelRefusedError` for one group of two, the scan lists that group's problem with `SCAN_PROBLEM_MESSAGES.modelRefused` and still saves the other group's draft.
- [ ] **Step 2: Run** `npx jest src/adapters/web/chat.gateway src/core/recipes/recipe-inbox.scanner`. Expected: FAIL.
- [ ] **Step 3: Implement** the gateway branch, before the `ModelUnavailableError` branch, logged at `warn`. Add the `problemReasonFor` branch.
- [ ] **Step 4: Run** the same paths. Expected: PASS. Then run the checkpoint.

### Task 4: `AnthropicModelAdapter`

**Files:**
- Modify: `server/package.json`, `server/package-lock.json`. Run `npm install --save-exact @anthropic-ai/sdk@<latest stable>`.
- Create:
  - `server/src/adapters/model/anthropic-model.adapter.ts`
  - `server/src/adapters/model/interfaces/anthropic-model-adapter-options.interface.ts`
  - `server/src/adapters/model/types/messages-create-function.type.ts`
  - Any message-mapping helper extracted into its own `*.mapper.ts` file, if the adapter gets long.
- Modify: `server/src/constants.ts`
- Test: `server/src/adapters/model/anthropic-model.adapter.spec.ts`

**Interfaces:**
- Consumes: `ModelPort`, `ModelRequest`, `ModelResponse`, `ChatMessage`, `ModelUnavailableError`, and `ModelRefusedError` from Task 3.
- Produces:
  - `type MessagesCreateFunction = (params: Anthropic.MessageCreateParamsNonStreaming) => Promise<Anthropic.Message>`
  - `interface AnthropicModelAdapterOptions { readonly messagesCreate: MessagesCreateFunction }`
  - `class AnthropicModelAdapter implements ModelPort { constructor(options: AnthropicModelAdapterOptions) }`
  - Constants: `ANTHROPIC_MAX_OUTPUT_TOKENS = 4096`, `ANTHROPIC_TIMEOUT_MILLISECONDS = 30_000`, `ANTHROPIC_MAX_RETRIES = 2`, `ANTHROPIC_EFFORT = 'low'`.

- [ ] **Step 1: Check the live API rules** before writing tests. Use the SDK README and types, or the docs. Settle the test expectations from what you find, and note any difference from this plan in the task report:
  - Haiku 5.5 accepts `thinking: {type: "disabled"}` at `effort: "low"`.
  - Haiku 5.5 supports `output_config.format`.
  - The placement rule for `{role: "system"}` inside `messages`.
  - Whether back-to-back `user` turns are allowed.
- [ ] **Step 2: Write the failing tests.** Use a fake `messagesCreate` that captures params and returns a canned `Anthropic.Message`.
  - `sends the model, limits, disabled thinking, low effort, and no sampling fields`: `model 'claude-haiku-5-5'`, `max_tokens 4096`, `thinking {type:'disabled'}`, `output_config.effort 'low'`, with no `temperature`, `top_p`, `top_k` or `tools` when `request.tools` is empty.
  - `puts the leading system message in the top-level system field with cache_control`: `system` is a one-element text block array with `cache_control {type:'ephemeral'}`, and `messages[0].role` is `'user'`.
  - `pairs several tool calls with tool_result blocks in one user message`: an assistant message with two `toolCalls`, followed by two `tool` messages, becomes an assistant message with two `tool_use` blocks carrying distinct deterministic ids. The next message is one `user` message with two `tool_result` blocks, in the same order, whose `tool_use_id`s match.
  - `throws when a tool message has no matching call`: plain `Error` (a programming error, not `ModelUnavailableError`).
  - `sends a system message after a user turn as a mid-conversation system message`: the finalize instruction after tool results stays `role 'system'`.
  - `sends a system message after an assistant turn as a user text turn`: the rejection notice becomes `role 'user'`.
  - `maps tools to name, description, input_schema with tool_choice auto`. Don't set `strict`; Curbie's tool-call validation is already a harness check (design §5). That's a builder's call, made because some skill schemas lack `additionalProperties: false`.
  - `maps responseSchema to output_config.format json_schema`.
  - `joins text blocks into content and turns tool_use blocks into toolCalls`. Thinking blocks are dropped.
  - `throws ModelRefusedError on stop_reason refusal`.
  - `returns partial content on stop_reason max_tokens`.
  - `maps SDK errors to ModelUnavailableError naming the cause without the key`: `AuthenticationError` gives a message containing `authentication`; `RateLimitError` gives `rate limit`; `APIConnectionTimeoutError` gives `timed out`; `APIConnectionError` gives `connect`; another `APIError` gives a message with its status. Build each error with the installed SDK's constructors. No message contains the configured key.
- [ ] **Step 3: Run** `npx jest src/adapters/model/anthropic-model.adapter`. Expected: FAIL.
- [ ] **Step 4: Implement** `chat(request)`, the mapping functions, and an `instanceof` chain from most to least specific, ending at `Anthropic.APIError`. Anything that isn't an SDK error is rethrown unchanged.
- [ ] **Step 5: Run** the same path. Expected: PASS. Then run the checkpoint; the architecture test must still pass.

### Task 5: Wiring, catalog, no-op loader, smoke test

**Files:**
- Create:
  - `server/src/adapters/model/claude-model-catalog.adapter.ts` (+ spec)
  - `server/src/adapters/model/hosted-model.loader.ts` (+ spec)
  - `server/src/adapters/model/model-adapters.factory.ts` (+ spec)
  - `server/src/adapters/model/interfaces/model-adapters.interface.ts`
- Modify: `server/src/app.module.ts` (the `MODEL`, `MODEL_CATALOG` and `MODEL_LOADER` providers, plus the startup log), `.claude/skills/curbie-check/check.sh:28`

**Interfaces:**
- Consumes: `CurbieConfig` from Task 1, `AnthropicModelAdapter` from Task 4, `ignoredStoredModelName()` from Task 2.
- Produces:
  - `interface ModelAdapters { readonly model: ModelPort; readonly catalog: ModelCatalogPort; readonly loader: ModelLoaderPort }`
  - `createModelAdapters(config: CurbieConfig): ModelAdapters`
  - `class ClaudeModelCatalogAdapter implements ModelCatalogPort`, which returns `CLAUDE_MODEL_NAMES`.
  - `class HostedModelLoader implements ModelLoaderPort`, whose `ensureLoaded` resolves immediately (Null Object).

- [ ] **Step 1: Write the failing tests.**
  - The catalog lists `['claude-haiku-5-5']`.
  - The loader resolves.
  - The factory returns an `AnthropicModelAdapter`, `ClaudeModelCatalogAdapter` and `HostedModelLoader` for `anthropic`.
  - It returns a `ModelLoadingDecorator`, `OllamaModelCatalogAdapter` and `OllamaModelLoader` for `ollama`.
- [ ] **Step 2: Run** `npx jest src/adapters/model`. Expected: FAIL.
- [ ] **Step 3: Implement.**
  - The factory builds `new Anthropic({apiKey, timeout: ANTHROPIC_TIMEOUT_MILLISECONDS, maxRetries: ANTHROPIC_MAX_RETRIES})` and passes `(params) => client.messages.create(params)`.
  - `app.module.ts` gets one `MODEL_ADAPTERS` provider, a new symbol in `constants.ts`. `MODEL`, `MODEL_CATALOG` and `MODEL_LOADER` read from it.
  - After `SETTINGS` is built, log one `warn` line through Nest's `Logger` when `ignoredStoredModelName()` is defined: `Stored model "<name>" isn't a <provider> model; using "<default>" until Settings is saved.`
  - In `check.sh`, add `ANTHROPIC_API_KEY=curbie-check-placeholder` to the boot line.
- [ ] **Step 4: Run** `npx jest src/adapters/model`. Expected: PASS. Then run the checkpoint with `check.sh`. Expected: tests, typecheck, build and boot all PASS.

### Task 6: Diagnostic supports both providers

**Files:**
- Modify: `diagnostics/model-contract.diagnostic.js`

- [ ] **Step 1:** Read `CURBIE_MODEL_PROVIDER`, defaulting to `anthropic`.
  - In `anthropic` mode, build `AnthropicModelAdapter` from `dist/` with a `messagesCreate` wrapper that times each call and logs `usage.input_tokens`, `usage.output_tokens` and `usage.cache_read_input_tokens`, the same way the Ollama path logs timing and tokens.
  - Default the model argument to `claude-haiku-5-5` in `anthropic` mode and `qwen3:4b-instruct` in `ollama` mode.
  - Exit with a clear message if `ANTHROPIC_API_KEY` is missing.
  - `--help` names both providers and says an Anthropic run costs a few cents.
- [ ] **Step 2:** Run `npm run build && node ../diagnostics/model-contract.diagnostic.js --help` from `server/`. Expected: the updated usage text, and no network call.
- [ ] **Step 3:** Checkpoint with `check.sh`. The architecture test's no-comments rule covers this file if it scans `diagnostics/`; either way, add no comments.

### Task 7: Docs, README and CLAUDE.md

**Files:**
- Modify: `docs/design.md`, `docs/installation.md`, `README.md`, `CLAUDE.md`

- [ ] **Step 1: `docs/design.md`.**
  - §4.5: Haiku through the Anthropic API is the default runtime, decided 2026-11-29. Record why: speed, cost, and the hardware ceiling. Record the request values and why thinking is off. Ollama is paused behind `CURBIE_MODEL_PROVIDER`, and the existing Ollama notes stay as that path's record.
  - The intro and self-hosted framing: questions, sources and recipe text now go to Anthropic, and Curbie needs the internet to answer.
  - §4.8: update the process diagram.
  - §5: the API key in the environment only, no server-side tools, a Console spend limit, and refusals.
  - §7.1: add Haiku's contract check as a risk to test early.
- [ ] **Step 2: `docs/installation.md`.**
  - A new Anthropic section: Console account, prepaid credit with auto-reload off, monthly spend limit, a key for Curbie alone, and setting `ANTHROPIC_API_KEY` on the M1 outside the repo.
  - Add `CURBIE_MODEL_PROVIDER`, `ANTHROPIC_API_KEY` and the provider-dependent `CURBIE_MODEL` default to the configuration table.
  - Mark Ollama as optional, needed only for `ollama` mode.
- [ ] **Step 3: `README.md`.**
  - Line 3 tagline: Claude Haiku through the Anthropic API, with a local Ollama model available as an option.
  - The "How it works" diagram, line 21: Model port → Anthropic API (Haiku), with Ollama as the alternative.
  - The tech stack row, line 51.
  - Prerequisites, line 61 onward: an Anthropic API key; Ollama is optional.
  - Line 76: without a key the server refuses to start in `anthropic` mode.
  - The configuration table, line 99 onward: add `CURBIE_MODEL_PROVIDER` and `ANTHROPIC_API_KEY`, and fix the `CURBIE_MODEL` row.
  - The project layout, line 151: the model adapters are Anthropic and Ollama.
  - The testing paragraph, line 191: no API key or Ollama needed.
  - The roadmap: add Phase 1-B.
- [ ] **Step 4: `CLAUDE.md`.**
  - Intro paragraph: Haiku through the Anthropic API by default, with local Qwen via Ollama behind a switch.
  - Status: Phase 1-B built, with the plan and spec paths, test counts from the final run, and the owner's live check pending.
  - The run command: add `ANTHROPIC_API_KEY`.
  - Layout: `adapters/model` covers Anthropic and Ollama.
  - Project rules: the SDK import is limited to `adapters/model/` and `diagnostics/`.
  - Keep the "don't duplicate design content" rule: point to design §4.5, don't copy it.
- [ ] **Step 5:** Run `bash .claude/skills/curbie-check/check.sh` from the repo root. Expected: all green. Then hand over to the owner.

### Task 8: Owner's live check (manual, on the M1)

1. Run `cd server && npm run build`. Then run `CURBIE_DATA_DIR=/Volumes/CURBIE_BRAIN/curbie npm start` with no key. Expected: startup refuses and names `ANTHROPIC_API_KEY`.
2. Start it again with `ANTHROPIC_API_KEY=<key>`. Expected: the log shows the "Stored model qwen3:4b-instruct isn't an anthropic model" line, and Settings shows `claude-haiku-5-5`.
3. Ask the Phase 1 contract questions and a skill question, such as a calculation or the time. Expected: answers with sources, "don't know" where it should, a few seconds per reply.
4. Ask "What's the recipe for Texas sheet cake?", then "Double it". Expected: the card, then the scaled card.
5. Drop a card photo in the inbox and SCAN INBOX. Expected: the draft is labelled through Haiku.
6. Restart with a wrong key. Expected: "The model isn't responding: … authentication …" in chat.
7. Run `ANTHROPIC_API_KEY=<key> node ../diagnostics/model-contract.diagnostic.js` from `server/`. Expected: timings and token counts, and no tool calls written into the reply text.
8. Start Ollama, then start Curbie with `CURBIE_MODEL_PROVIDER=ollama`. Expected: it behaves as before Phase 1-B, and the log notes the stored Claude model, if one was saved, being ignored.
9. Check the Console's Usage page against the per-chat estimate.
