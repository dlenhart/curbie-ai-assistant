# Curbie Phase 1-B: Haiku as the Main Model

Design, 2026-11-29. Owner-approved approach: B (a provider switch at startup).

## Intent

Qwen on the M1 keeps the answer contract but feels slow (4–12 s per reply with `qwen3:4b-instruct`, 20–70 s with thinking models), and every model upgrade runs into the hardware. Claude Haiku 5.5 through the Anthropic API should answer in a second or two and costs about a dollar a month at household volume ($0.10 / $0.50 per million input / output tokens). Phase 1-B makes Haiku Curbie's main model. Later phases depend on it, so it comes before them.

The local model is **paused, not removed**. The Ollama adapters, loader, catalog, their tests, and the LaunchAgent scripts stay and keep working. Nothing new is built on them in this phase.

## Goals

- Every model call (chat tool rounds, the finalize answer, recipe line labelling) goes to `claude-haiku-5-5` by default.
- One startup setting switches back to Ollama with today's behavior, unchanged.
- The answer contract, tool-call validation, confirm-before-save, and the web consent gate stay harness checks in code (design §5), with no changes to their logic.
- API failures are loud: a clear chat error, never a silent retry loop or a fake answer.

## Non-goals

- Streaming replies. The reply is a structured JSON answer that code turns into text and cards; streaming it is a separate change.
- Picking the model per request, or mixing Claude and Ollama models in one Settings list (approach C, deferred with the local model work).
- Replacing Apple Vision OCR with Claude vision. A possible later phase; it would drop the Swift helper and the Mac requirement.
- Rate limiting inside Curbie. The prepaid API balance and a Console spend limit cap the cost.
- Any Anthropic server-side tool (web search, web fetch, code execution).

## Anti-goals

- Weakening a code-enforced policy to suit the API.
- Putting the API key in the repo, SQLite, logs, or any rendered page.
- Letting a stored Ollama model name reach the Anthropic API (or the reverse) after switching providers.

## Constraints

- Ports and adapters: the Anthropic SDK is imported only under `server/src/adapters/model/`. `server/src/core/` changes as little as possible and stays IO-free.
- Project conventions apply: no comments, one declaration per file in role folders with role suffixes, all constants in `server/src/constants.ts`, TDD, specs mirror files.
- New dependency: `@anthropic-ai/sdk`, pinned to an exact version, installed with `npm ci`-compatible lockfile changes.
- No network calls at startup. Boot must stay fast and work when the internet is down (the error shows up on the first chat).
- `/curbie-check`'s boot smoke test must keep passing.

## Approaches

| | Approach | Trade-off |
|---|---|---|
| A | Swap the wiring; leave the Ollama code compiled but unwired. | Smallest change, but the local model can't run without code edits and rots. |
| **B** | **Startup provider switch, `CURBIE_MODEL_PROVIDER=anthropic\|ollama`, default `anthropic`.** | About 20 lines more than A; the local model stays one setting away. Two wiring paths to keep compiling. |
| C | Settings lists Claude and Ollama models; a router picks the adapter per request. | Switchable from the browser, but it is real local-model work (merged catalog, load step for some models, Ollama-down handling). Deferred. |

The owner picked **B** (2026-11-29).

## Design

### Configuration

- `CURBIE_MODEL_PROVIDER`: `anthropic` (default) or `ollama`. Any other value refuses startup with a clear message, the same way other bad config does today.
- `ANTHROPIC_API_KEY`: required when the provider is `anthropic`. Missing or empty refuses startup and names the variable. It is read by the config parser and passed to the adapter explicitly; it is never logged.
- `CURBIE_MODEL`: still sets the default model name. When unset, the default depends on the provider: `claude-haiku-5-5` for `anthropic`, `qwen3:4b-instruct` for `ollama`. With `anthropic`, a `CURBIE_MODEL` that isn't in the Claude model list refuses startup.
- `OLLAMA_BASE_URL` keeps its meaning and is ignored in `anthropic` mode.

### Composition root (`app.module.ts`)

The config's provider selects one of two adapter sets for the three model tokens:

| Token | `anthropic` | `ollama` (today's wiring) |
|---|---|---|
| `MODEL` | `AnthropicModelAdapter` | `ModelLoadingDecorator(OllamaModelLoader, OllamaModelAdapter)` |
| `MODEL_CATALOG` | `ClaudeModelCatalogAdapter`: a fixed list from `constants.ts` | `OllamaModelCatalogAdapter` |
| `MODEL_LOADER` | a no-op loader that resolves immediately (Null Object), so the Settings controller's background load needs no change | `OllamaModelLoader` |

The selection lives in a small factory in `adapters/model/` (for example `model-adapters.factory.ts`, returning the three) so `app.module.ts` stays declarative. Exact naming is the builder's.

### The Claude model list

Phase 1-B ships one model: `claude-haiku-5-5`. Adding Sonnet 5.5 later is a constant plus its refusal-fallback setting (it needs the server-side fallback beta; Haiku has no server-side fallback). *Builder's call, recorded: start with Haiku only to keep the first cut small.*

### `AnthropicModelAdapter`

Implements `ModelPort.chat(request)` with `client.messages.create` (non-streaming).

**Message mapping** from Curbie's `ChatMessage[]` to the Messages API:

- The leading `system` message becomes the top-level `system` field, marked for prompt caching (`cache_control: {type: "ephemeral"}`). Caching only takes effect above the model's minimum prefix length; below it the request still works.
- Later `system` messages (the finalize instruction, the rejection notice) become mid-conversation system messages (`{role: "system", ...}` inside `messages`), which Haiku 5.5 supports. The API requires each to follow a `user` message or be last and followed by an assistant turn. Where Curbie's sequence puts a system message right after an assistant message (the rejection notice), the adapter sends it as a `user` text turn instead. The builder confirms the placement rule against the live docs and covers both shapes with tests.
- `assistant` messages with tool calls become `text` + `tool_use` blocks. Curbie's core has no tool-call ids, so the adapter generates deterministic ids from position (message index and call index), and pairs the `tool` messages that follow, in order, with those ids as `tool_result` blocks in one `user` message. Tool messages only exist within one turn (history stores only user and assistant text), so ordering is reliable. A tool message with no matching call is a programming error and throws.
- Tool definitions map to `{name, description, input_schema}` without `strict`. Curbie already validates tool calls in the harness (design §5), and some skill schemas lack `additionalProperties: false`, which strict mode requires. *Builder's call, recorded (2026-11-29).*
- `responseSchema` maps to structured outputs, `output_config: {format: {type: "json_schema", schema}}`. The parsed JSON still goes through the existing ajv validation in core; the API guarantee doesn't replace it.
- `tool_choice` stays `auto`.

**Request settings**, all constants in `constants.ts`:

- `max_tokens`: 4,096. Replaces the 512-token Ollama cap for this path; it also retires the deferred "512-token cap on long labelling replies" finding.
- Thinking: **off** on every call (`thinking: {type: "disabled"}`, which Haiku 5.5 accepts at effort `high` or below), with `effort: "low"`. Two reasons. Speed is the point of this phase. And with thinking on, every tool round would have to send the previous turn's thinking blocks back unchanged, signatures included. Curbie's `ModelResponse` and assistant `ChatMessage` can't carry those today, so any question that uses a skill would fail on its second model call. *Builder's call, recorded (2026-11-29).* If the diagnostic shows Haiku breaking the answer contract without thinking, the fix is an opaque provider-data field on `ModelResponse` and the assistant `ChatMessage` that the orchestrator passes through untouched. That is a core change and needs the owner's sign-off first. Without thinking, a model can sometimes write a tool call into its visible text instead of a `tool_use` block. The harness already treats a reply with no tool calls as "done gathering", so the worst case is a missing source, not a crash. The diagnostic checks for it. The builder confirms the disabled-thinking rule for Haiku 5.5 against the live docs.
- Timeout: 30 s per request. SDK retries: 2 (the SDK default, which retries 429, 5xx, and connection errors only).
- No `temperature` or other sampling fields (the API rejects them).

**Response mapping:**

- `stop_reason: "refusal"` throws a new error (for example `ModelRefusedError`) that the chat shows as a plain "Curbie can't help with that" style message. *Exact wording is the builder's, in `constants.ts`.*
- `stop_reason: "max_tokens"` returns what arrived; a truncated finalize answer is invalid JSON and takes the existing re-prompt and "don't know" path.
- `text` blocks join into `content`; `tool_use` blocks become `toolCalls` (`input` is already an object). Thinking blocks are ignored.
- SDK errors map to `ModelUnavailableError` with a message that names the cause without the key: authentication (bad key), rate limit, out of credit or spend limit, overloaded, timeout, connection. These already surface as the chat's "The model isn't responding." path; the log line carries the detailed cause.

### Settings

- The Settings model dropdown lists the active provider's catalog. In `anthropic` mode that is the fixed list, so it can't be "unavailable".
- Provider-specific wording becomes neutral: `modelNotInstalled` ("That model isn't installed in Ollama.") becomes "That model isn't available." and the `settings.hbs` hint about Ollama only shows in `ollama` mode (or becomes neutral). *Exact wording is the builder's.*
- **Switching providers with a stored model works the same in both directions.** SQLite may hold `qwen3:4b-instruct` from before, or `claude-haiku-5-5` after a save in `anthropic` mode. On read, a stored model name that doesn't belong to the active provider is ignored and that provider's default is used, with one log line at startup. One predicate decides "belongs":
  - For `anthropic`: the name is in the Claude list.
  - For `ollama`: the name is non-empty and **not** in the Claude list.
  
  The stored value isn't overwritten until the household saves Settings. Both directions get tests. *Builder's call, recorded (2026-11-29).* The mechanism is up to the builder.
- **Refusals in the recipe scan** become a problem on that one card, listed on Manage › Recipes, and don't fail the whole scan. In chat, `chat.gateway.ts` gets a `ModelRefusedError` branch.

### Tooling and docs

- `/curbie-check`'s boot smoke test sets `ANTHROPIC_API_KEY` to a placeholder so the default `anthropic` path boots (boot makes no network calls).
- `diagnostics/model-contract.diagnostic.js` works with either provider through the same config. Each run against Anthropic costs a few cents; its `--help` says so.
- Docs updated in this phase: design §4.5 (Haiku is the default runtime; Ollama paused behind the switch), the self-hosted and privacy framing (questions, sources, and recipe text now go to Anthropic), §4.8's process diagram, §5 (the API key, no server tools, the Console spend limit), `installation.md` (Console account, prepaid credit, spend limit, key in the environment, `CURBIE_MODEL_PROVIDER`), CLAUDE.md Status, and the dev log.

### Acceptance

1. All automated tests, typecheck, build, and `/curbie-check` pass.
2. The owner's live check on the M1 with a real key:
   - Startup with no key refuses and names `ANTHROPIC_API_KEY`.
   - Chat answers the Phase 1 contract questions with sources, says "don't know" where it should, and replies in a few seconds. `model-contract.diagnostic.js` logs timings.
   - A recipe question returns the code-built card; "double it" scales it.
   - SCAN INBOX labels a card through Haiku.
   - A revoked or wrong key gives the loud chat error, and the log names authentication.
   - `CURBIE_MODEL_PROVIDER=ollama` with Ollama running behaves exactly as before.
3. The Console shows the spend matching the per-chat estimate.

## Left to the builder

- File and class names within the conventions.
- The pinned SDK version (latest stable at build time) and the exact SDK calls, taken from the SDK docs, not memory.
- Error wording, constant names, and test structure.
- Whether the provider factory or the settings model-ownership check lives in `adapters/` or `core/`, as long as core stays IO-free.
