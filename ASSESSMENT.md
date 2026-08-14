# Repatch Current State Assessment
This file is overwritten at the start of each loop cycle.

---

## 1. Architecture and System Design — [Functional]

**Evidence:**
- Clean separation: `orchestrator/` (state machine, steps), `inference/` (multi-provider), `sandbox/` (Docker+Nixpacks), `tools/` (registry), `adapters/` (git/GitHub), `plugins/` (extensibility), `utils/` (cross-cutting)
- State machine in `machine.ts` drives 7 steps: UNDERSTAND→EXPLORE→REPRODUCE→PLAN→EXECUTE→VERIFY→SUBMIT
- Strategy pattern for steps — each step is a self-contained class with its own prompt and tool subset
- Map of Truth (file tree) generated upfront to ground the LLM
- Fuzzy surgical matching in ExecuteStep for resilient edits
- Path traversal protection in tool execution
- **NEW:** EventBus with 18 typed events for observability (step, tool, LLM, budget, checkpoint, run)
- **NEW:** Plugin System — Dynamic registration of custom steps, tools, providers via `PluginRegistry`
- **NEW:** Provider Interface — Extracted to `inference/interfaces.ts` for decoupling
- **NEW:** EventBus consumers — metrics collector, structured logger, webhook emitter

**Structural Debt:**
- Orchestrator is a god object (handles tool execution, persistence, step routing, event emission)
- No plugin loading mechanism from config/file (programmatic only)

## 2. Core Agent Capabilities — [Functional]

**Tool Use Reliability:** [Functional] — Parallel batching in EXPLORE, retry logic in provider, fuzzy matching fallback in EXECUTE. **NEW:** Structured tool call validation (Zod schema), configurable tool timeout (default 5min), circuit breaker per provider.

**Memory:** [Functional] — Checkpoint resume implemented. `PersistenceManager` saves state after each step; `--resume` flag on `fix`/`reproduce` and `resume` command load checkpoint and continue from `savedState.currentStep`. Cross-session memory works for single-repo runs.

**Planning:** [Functional] — PlanStep reads visited files, produces JSON plan with root cause and line-level changes. Research gate forces EXPLORE if no files visited. But: plans are single-shot, no iterative refinement.

**Autonomy:** [Functional] — Full loop runs without human intervention until SUBMIT (interactive review). Can backtrack: EXECUTE→PLAN on failure, VERIFY→PLAN on lint fail. But: max 20 steps hardcoded, no dynamic budget.

**Error Recovery:** [Functional] — Try/catch in transition, error logs in state, backtrack on lint/test failure. **NEW:** Exponential backoff for LLM errors (built into `withRetry`), circuit breaker per provider (5 failures → open, 30s timeout → half-open).

## 3. Code Quality and Production Readiness — [Functional]

**Tests:** 98 tests passing (1 pre-existing failure: MimoProvider requires API key). Coverage unknown.

**Types:** Strong TypeScript throughout. Zod schemas for config. Minimal `any` usage.

**Error Handling:** Consistent try/catch with error logging. But: some silent failures (e.g., JSON parse in UNDERSTAND falls back silently).

**Dead Code:** **REMOVED** — `review-agent.ts` (25KB) and `simulate_review.ts` deleted; `review` CLI command removed.

**Patterns:** **CONSISTENT** — All orchestrator steps now use `logger` (spinner + colored output) instead of mixed `console.log`/`logger`. Internal debugging via `logger.debug` (DEBUG=true).

## 4. User-Facing Features — [Functional]

**Working:** `repatch fix <url> -i "issue"`, `repatch reproduce`, `repatch verify`, `repatch explore`, `repatch check`, `repatch configure`, `repatch pr <url> --fix`

**NEW:** 
- `repatch fix <url> -i "issue" --budget 0.50` — cost tracking with budget enforcement
- `repatch triage <repo-url> --good-first` — list "good first issue" and "help wanted" issues
- `repatch fix-multi <repo-url> --issues "issue1,issue2" --parallel 2` — fix multiple issues sequentially/parallel
- `getGoodFirstIssues()` / `listIssues()` in GitHub adapter for programmatic access
- `--local` flag on `fix`, `reproduce`, `resume`, `pr` — native execution without Docker
- **EventBus** — 18 typed events for monitoring/observability
- **Plugin System** — custom steps, tools, providers (with examples in `src/plugins/examples.ts`)
- **Circuit Breaker** — per-provider failure isolation

**Parallel Multi-Issue (IMPLEMENTED):**
- `fix-multi --parallel N` — runs up to 3 workers concurrently
- Each worker gets isolated working dir (`repo-worker-0`, `repo-worker-1`, etc.)
- Shared sandbox image built once, reused across workers
- Results aggregated with summary

**Local Execution (IMPLEMENTED):**
- `run_local_command` tool — executes commands using Nixpacks-detected toolchain (Node, Python, Go, Rust, etc.)
- Automatic dependency installation via `npm install`, `pip install`, `go mod download`, `cargo build`, etc.
- Language detection via Nixpacks (with fallback heuristics for 8 languages)
- `--local` mode fully functional for sandboxed execution

**Missing (High Value):**
- Iterative plan refinement
- Dynamic step budget
- Plugin loading from config file

## 5. Distribution and Packaging — [Production]

**Install:** **Multiple channels available** —
- **Homebrew (macOS):** `brew tap Sagar-024/repatch && brew install repatch`
- **Scoop (Windows):** `scoop bucket add repatch https://github.com/Sagar-024/scoop-repatch && scoop install repatch`
- **One-line scripts:** `curl -fsSL .../install.sh | bash` (Linux/macOS), `irm .../install.ps1 | iex` (Windows)
- **GitHub Releases:** Pre-built binaries with SHA256 checksums for every tagged release
- **npm:** `npm install -g .` for developers

**Binaries:** Pre-built for Windows (52MB), Linux (61MB), macOS x64 + arm64 (66MB each) via esbuild + pkg. Located in `dist/`.

**CI/CD:** GitHub Actions release workflow — builds binaries for all platforms, generates checksums, creates GitHub Release, auto-updates Homebrew formula on tag push.

## 6. Documentation and Onboarding — [Polished]

**README:** Comprehensive — architecture, install, config, usage, limitations. Quickstart works.

**NEW:** Complete documentation suite:
- `ARCHITECTURE.md` — mermaid diagrams for state machine, inference layer, sandbox, tool registry, data flow, file structure
- `CONTRIBUTING.md` — dev workflow, coding standards, testing, commit convention, PR checklist, adding steps/tools/providers
- `TROUBLESHOOTING.md` — 50+ common issues with fixes (install, config, Docker, local mode, LLM errors, execution, performance, debugging)
- `API_REFERENCE.md` — complete tool schemas (8 tools), step interfaces, core types, provider interface, config schema, CLI flags

**Gaps:**
- No plugin authoring guide
- No architecture decision records (ADRs)

## 7. Security and Guardrails — [Functional]

**Input Validation:** Path traversal check in `machine.ts:119-125`. **NEW:** CLI-level validation on `--issue` and `--hint` via `validateUserInput()` — rejects oversized (>10KB), binary, control-char, or injection-pattern inputs.

**Secrets:** `.repatch.yaml` template has empty keys. Config loader reads from env. **COMPLETE:** All 4 providers (OpenAI, Anthropic, GeminiAPI, Mimo) use `safeLogError()` — API keys, tokens, secrets redacted in error logs.

**Dependencies:** **CI INTEGRATED** — GitHub Actions workflow runs `npm audit --audit-level=high` on push/PR. SBOM generation via CycloneDX on every build. 3 remaining low/moderate vulns (esbuild, uuid via dockerode).

**Permission Boundaries:** Agent can run arbitrary commands in container, write any file in repo. No sandbox escape protection beyond Docker.

**Prompt Injection:** **MITIGATED** — Created `src/utils/sanitize.ts` with `sanitizeForPrompt()`, `validateUserInput()`, `wrapUserData()`. All 5 orchestrator steps (UNDERSTAND, EXPLORE, PLAN, EXECUTE, SUBMIT) now wrap user data in explicit delimiters (`<<<LABEL_START>>>`/`<<<LABEL_END>>>`). 10 injection patterns neutralized. 28 tests added.

---

## Priority Decision

**Top Priority: Orchestrator Refactor — Split God Object**

**Reasoning:**
1. **Maintainability** — Orchestrator handles: state machine, tool execution, persistence, event emission, step routing, budget, local context, sandbox management. Too many responsibilities.
2. **Testability** — Hard to unit test individual concerns when coupled.
3. **Extensibility** — Plugin system needs clean extension points, not a monolith.

**Plan:**
- Extract `ToolExecutor` class (tool resolution, validation, timeout, path resolution)
- Extract `StepRouter` class (step instantiation, plugin lookup)
- Extract `PersistenceManager` class (already done, needs integration)
- Extract `BudgetManager` class
- Keep `Orchestrator` as thin coordinator

**Runner-up: Iterative Plan Refinement** — Allow PLAN step to revise plan based on EXECUTE/VERIFY feedback instead of single-shot.

**Runner-up: Plugin Config Loading** — Load plugins from `.repatch.yaml` or `plugins/` directory instead of programmatic only.

**Runner-up: Dynamic Step Budget** — Replace hardcoded 20-step max with cost/iteration-based budget.