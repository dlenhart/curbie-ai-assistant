<p align="center">
  <img src="server/public/images/curbie.png" alt="Curbie, a pixel-art mushroom mascot" width="160">
</p>

<h1 align="center">Curbie AI Assistant</h1>

A small, self-hosted AI assistant for the home network. Curbie runs on an always-on Mac M1, uses Claude Haiku through the Anthropic API as its model (a local Qwen model through [Ollama](https://ollama.com) is available as an option), answers **only** from the sources and skills it is given, and says plainly when it doesn't know.

Curbie is an experiment in building a self-contained, partly offline AI assistant. Storage and knowledge bases (offline Wikipedia and Gutenberg in a later phase) live on one machine. In the default mode the model call goes to the Anthropic API, so questions, sources and recipe text leave the house and Curbie needs the internet to answer; `CURBIE_MODEL_PROVIDER=ollama` keeps the model local. Other lookups such as weather or news are specific, and web search happens only when the user explicitly agrees to it.

- **Factual over agreeable.** "I don't know" is a valid answer. Curbie doesn't cave to pushback without new evidence.
- **Grounded.** Every factual answer cites a source that was actually retrieved in that turn. No silent answers from the model's training data.
- **Policies live in code, not prompts.** A small model told "ask first" will eventually skip asking, so the harness enforces the rules itself.
- **Home-hosted.** The data and UI run on one machine on the LAN, and Curbie itself is never exposed to the internet. The model is the one thing that leaves: Anthropic's API by default, or local Ollama if you choose.

> **Status:** Phases 1–3 are built and committed: chat over WebSocket, the answer contract, SQLite transcripts, LAN access, Settings, the clock skill, and recipes (photos read by an Apple Vision OCR helper, reviewed on Manage › Recipes, answered with a code-built recipe card). Phase 1 passed its live check on the M1 with `qwen3:4b-instruct` (replies in 4–12 s). Later phases are mapped in the [Phase 1 plan](docs/superpowers/plans/2026-10-01-curbie-phase-1-walking-skeleton.md#phase-map).
>
> **Phase 1-B, Claude Haiku as the main model** (built 2026-11-29 on branch `phase-1b-haiku`, uncommitted; the live check on real Haiku is pending). The local 4B Qwen keeps the answer contract but is slow, and every upgrade runs into the hardware. Claude Haiku 5.5 through the Anthropic API should answer in a second or two for an estimated dollar a month at household volume. Ollama stays in the code, paused behind a startup switch (`CURBIE_MODEL_PROVIDER=ollama`). The trade-off: questions, sources, and recipe text go to Anthropic, and Curbie needs the internet to answer. Spec: [`2026-11-29-curbie-phase-1b-haiku-design.md`](docs/superpowers/specs/2026-11-29-curbie-phase-1b-haiku-design.md); plan: [`2026-11-29-curbie-phase-1b-haiku.md`](docs/superpowers/plans/2026-11-29-curbie-phase-1b-haiku.md).

### Name inspiration

Curbie is named after a robot character from *Caspian Porter*, a comic book series created & written by myself. That character was inspired by V.I.N.CENT, the robot from Disney's 1979 film *The Black Hole*.

## How it works

```
Browser ──WebSocket──▶ Chat gateway ──▶ Conversation orchestrator ──▶ Model port ──▶ Anthropic API (Haiku)
                                                                     (or Ollama / Qwen, in ollama mode)
                                              │
                                              ├──▶ Tool registry ──▶ Skill adapters (calculator, …)
                                              ├──▶ Answer contract (validates the model's structured answer)
                                              └──▶ Transcript repository ──▶ SQLite
```

1. A message arrives over the WebSocket and goes into a single generation queue, so the model handles one reply at a time.
2. The orchestrator builds a system prompt from the loaded skill documents and recent history, then calls the model.
3. If the model requests a tool, the registry validates the call against that tool's JSON Schema and runs the adapter. Each result gets a source ID. Up to `CURBIE_MAX_TOOL_ROUNDS` rounds are allowed.
4. The model's final reply must be a structured answer: `{ category, text, sourceIds, quotes }`, where `category` is one of `cited`, `dont_know`, `generated`, or `conversational`.
5. The **answer contract** rejects a `cited` answer with no sources, a citation of a source that wasn't retrieved this turn, or a quote that doesn't appear verbatim in the source. A rejected answer is re-prompted once, then becomes "I don't know."
6. The reply and its harness-rendered citations are stored and sent back to the browser, where they're rendered as plain text.

### Answer types in the UI

| Badge | Meaning |
|---|---|
| **Sourced** (cyan) | Grounded in cited sources, listed under the reply |
| **Don't know** (yellow) | Nothing in Curbie's sources answers it |
| **Generated** (orange) | Curbie's own output (e.g. code), not sourced fact |
| **Error** (red) | Something failed, such as the model not responding |
| *(none)* | Conversational small talk, with no factual claims |

## Tech stack

| Concern | Choice |
|---|---|
| Backend | NestJS 11 (TypeScript), Node ≥ 20.19 (24 LTS on the host) |
| Web UI | Handlebars templates and a small hand-written client script over WebSocket. No frontend framework. |
| Model | Claude Haiku 5.5 through the Anthropic API (`@anthropic-ai/sdk` 1.14.0) by default; Ollama running `qwen3:4b-instruct` behind `CURBIE_MODEL_PROVIDER=ollama` |
| Storage | SQLite via `better-sqlite3`, with versioned schema migrations |
| Validation | ajv for tool arguments and structured answers |
| Math | mathjs with dangerous functions disabled. Never `eval`. |
| Tests | Jest and supertest |

## Getting started

### Prerequisites

Curbie needs an Anthropic API key in the default mode; [`docs/installation.md`](docs/installation.md) §1.5c walks through getting one. Ollama is optional and needed only for `ollama` mode.

`scripts/install.sh` checks the Mac for everything else Curbie needs (Xcode Command Line Tools, Homebrew, Node, Ollama, the models, the data folder, sleep settings) and offers to install what's missing, asking before each step.

```bash
scripts/install.sh             # check and offer to install
scripts/install.sh --check     # report only
scripts/install.sh --dry-run   # show what each "yes" would run, without running it
```

Or by hand:

```bash
brew install node@24
# only for CURBIE_MODEL_PROVIDER=ollama:
brew install ollama
ollama pull qwen3:4b-instruct
```

In `ollama` mode, Ollama is optional on a development machine: without it the server still starts, and chat replies show a "Curbie couldn't get an answer from the model" error.

### Data folder

Curbie refuses to start unless its data folder exists and contains a marker file. This guards against writing to the wrong place when the USB drive isn't mounted.

```bash
mkdir -p /Volumes/<usb-drive>/curbie
touch /Volumes/<usb-drive>/curbie/.curbie-data-dir
```

### Build and run

```bash
cd server
npm ci
npm test
npm run build
ANTHROPIC_API_KEY=<your key> CURBIE_DATA_DIR=/Volumes/<usb-drive>/curbie npm start
```

Without a key the server refuses to start in `anthropic` mode, naming `ANTHROPIC_API_KEY`. Then open <http://127.0.0.1:3000>.

### Configuration

| Variable | Default | Notes |
|---|---|---|
| `CURBIE_DATA_DIR` | *(required)* | Absolute path to the data folder |
| `CURBIE_MODEL_PROVIDER` | `anthropic` | `anthropic` or `ollama` |
| `ANTHROPIC_API_KEY` | *(required in `anthropic` mode)* | Never logged; keep it out of the repo |
| `CURBIE_MODEL` | `claude-haiku-5-5` (`anthropic`), `qwen3:4b-instruct` (`ollama`) | Default model for the provider; the Settings page overrides it |
| `OLLAMA_BASE_URL` | `http://127.0.0.1:11434` | `ollama` mode only |
| `CURBIE_HTTP_HOST` | `127.0.0.1` | IP address or `localhost`; `0.0.0.0` serves the home network |
| `CURBIE_HTTP_PORT` | `3000` | |
| `CURBIE_SKILLS_DIR` | repo `skills/` | |
| `CURBIE_HISTORY_MESSAGE_LIMIT` | `10` | 0–100 past messages sent to the model |
| `CURBIE_MAX_TOOL_ROUNDS` | `4` | 1–10 |

Invalid values fail at startup with a clear error rather than falling back silently. See [`docs/installation.md`](docs/installation.md) for the full host setup, including the offline Wikipedia and Gutenberg downloads planned for later phases.

## Skills

A skill is a **Markdown document plus an adapter**. The document's front matter declares the tools and their JSON Schema parameters. The body tells the model when and how to use them. Skill documents live in [`skills/`](skills/) and are loaded at startup.

```markdown
---
name: calculator
description: Exact arithmetic, percentages, and unit conversions.
kind: lookup
adapter: calculator
tools:
  - name: evaluate_expression
    description: Evaluate a math expression or unit conversion.
    parameters:
      type: object
      properties:
        expression: { type: string }
      required: [expression]
      additionalProperties: false
---

# Calculator

## How to answer
- Never compute numbers yourself. Always call evaluate_expression.
```

The `adapter` field must name an adapter that exists in code. There is deliberately no generic "call any endpoint" skill, and no shell or command-execution tool at all.

## Project layout

```
server/
  src/
    core/              Pure domain logic: answers, conversation, model port, skills, sources, shared
      testing/         Test doubles (scripted model, in-memory repository, fixed clock)
    adapters/
      model/           Anthropic and Ollama adapters, model catalogs, adapter factory
      persistence/     SQLite, migrations, data-folder guard
      skills/          Calculator, skill-directory loader
      system/          Clock, ID generator
      web/             WebSocket gateway, chat page controller, app configurator
    infrastructure/
      config/          Environment parsing and validation
    app.module.ts      Composition root
    constants.ts       Every constant in the app
    main.ts            Entry point
  views/               Handlebars templates
  public/              Client JS and CSS
skills/                Skill documents
scripts/install.sh     Host setup check
docs/                  Design, plans, installation, mockups, dev log
```

## Architecture rules

Curbie uses **ports and adapters** (hexagonal architecture). Several rules are enforced by `server/src/architecture.spec.ts`, so breaking them fails the build:

- `core/` is pure TypeScript: no IO and no NestJS imports. It depends only on interfaces (ports).
- `constants.ts` imports nothing. All constants live there.
- Nothing imports `child_process` except the OCR invoker.
- Nothing imports `@anthropic-ai/sdk` except `adapters/model/` (and `diagnostics/`).

Codebase conventions:

- **One declaration per file**, in a role folder with a role suffix: `interfaces/x.interface.ts`, `types/x.type.ts`, `errors/x.error.ts`, otherwise `<name>.<role>.ts` (e.g. `conversation.orchestrator.ts`, `ollama-model.adapter.ts`). Specs mirror their subject.
- **No comments in code.** If something needs explaining, rename or restructure it.
- **Test-driven.** The test comes first.
- **Model output is text, never markup.** Replies are rendered with `textContent`.

## Testing

```bash
cd server
npm test            # full Jest suite
npm run typecheck
```

The suite covers the core domain, every adapter, the architecture rules, and an end-to-end integration test. The model is scripted (`core/testing/scripted.model.ts`), so no Anthropic API key or Ollama is needed. Shared behavior such as the transcript repository is checked with contract tests that run against both the in-memory and SQLite implementations.

## Roadmap

| Phase | Scope |
|---|---|
| **1. Walking skeleton** | Chat, calculator, answer contract, SQLite transcripts (built) |
| 1-B. Haiku as the main model | Claude Haiku 5.5 via the Anthropic API as the default model; Ollama paused behind `CURBIE_MODEL_PROVIDER` (built, live check pending) |
| **2. LAN access & settings** | LAN over plain HTTP, Host/Origin guard, page frame and nav, Manage hub, Settings, clock skill (built) |
| 3. Documents & recipes | Recipes: inbox scan, Apple Vision OCR helper, review and approve, recipe card and scaling (built). Manuals, PDFs, and the device catalog (deferred) |
| 4. Scheduler & notifications | Timers, reminders, alert inbox, email, quiet hours, health checks |
| 5. Memory | Long-term facts, lists, logs, conversation history and resume, undo |
| 6. Lookup skills | Weather, news, calendar, consent-gated web search, `@mentions` |
| 7. Proactive | Watchers, morning briefing |
| 8. Honesty hardening | Checking pass, pushback rule, injection blocking, real-model evals |
| 9. Manage UI | Remaining Manage pages, Health dashboard, skill builder, markdown rendering |
| 10. Knowledge bases | Offline Wikipedia and Gutenberg from Kiwix ZIM files |
| 11. Coding & deployment | Coding model, persona, launchd, deploy script |

**No users or authentication, ever.** Curbie is an open chat for anyone on the home network and is never exposed to the internet. The trade-offs are in design §5.3.

## Documentation

- [`docs/design.md`](docs/design.md): the full design, with every decision, guardrail, and open question
- [`docs/installation.md`](docs/installation.md): host, dev machine, and client requirements, configuration, and knowledge-source downloads
- [`docs/superpowers/plans/`](docs/superpowers/plans/): phase build plans
- [`docs/mockups/`](docs/mockups/): approved static mockups of every page (open in a browser)
- [`docs/dev-log.md`](docs/dev-log.md): a running log of how Curbie is being built
