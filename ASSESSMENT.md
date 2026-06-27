# Repatch Current State Assessment
This file is overwritten at the start of each loop cycle.

---

## 1. Architecture and System Design — [Functional]

**Evidence:**
- Clean separation: `orchestrator/` (state machine, steps), `inference/` (multi-provider), `sandbox/` (Docker+Nixpacks), `tools/` (registry), `adapters/` (git/GitHub)
- State machine in `machine.ts` drives 7 steps: UNDERSTAND→EXPLORE→REPRODUCE→PLAN→EXECUTE→VERIFY→SUBMIT
- Strategy pattern for steps — each step is a self-contained class with its own prompt and tool subset
- Map of Truth (file tree) generated upfront to ground the LLM
- Fuzzy surgical matching in ExecuteStep for resilient edits
- Path traversal protection in tool execution

**Structural Debt:**
- No plugin/extension system for custom steps or tools
- Orchestrator is a god object (handles tool execution, persistence, step routing)
- Tight coupling: steps import provider directly, not via interface
- No event bus or hook system for observability

## 2. Core Agent Capabilities — [Functional]

**Tool Use Reliability:** [Functional] — Parallel batching in EXPLORE, retry logic in provider, fuzzy matching fallback in EXECUTE. But: no structured tool call validation, no timeout per tool.

**Memory:** [Functional] — Checkpoint resume implemented. `PersistenceMiddleware` saves state after each step; `--resume` flag on `fix`/`reproduce` and new `resume` command load checkpoint and continue from `savedState.currentStep`. Cross-session memory now works for single-repo runs.

**Planning:** [Functional] — PlanStep reads visited files, produces JSON plan with root cause and line-level changes. Research gate forces EXPLORE if no files visited. But: plans are single-shot, no iterative refinement.

**Autonomy:** [Functional] — Full loop runs without human intervention until SUBMIT (which has interactive review). Can backtrack: EXECUTE→PLAN on failure, VERIFY→PLAN on lint fail. But: max 20 steps hardcoded, no dynamic budget.

**Error Recovery:** [Functional] — Try/catch in transition, error logs in state, backtrack on lint/test failure. But: no exponential backoff for LLM errors, no circuit breaker.

## 3. Code Quality and Production Readiness — [Functional]

**Tests:** 71 tests, 70 passing. 1 failure (MimoProvider test requires API key). Coverage unknown.

**Types:** Strong TypeScript throughout. Zod schemas for config. `any` used in tool handlers and some mocks.

**Error Handling:** Consistent try/catch with error logging. But: some silent failures (e.g., JSON parse in UNDERSTAND falls back silently).

**Dead Code:** `review-agent.ts` (25KB) appears unused by main CLI. `simulate_review.ts` in tests.

**Patterns:** Inconsistent — some steps use `console.log`, others use `logger`. Mix of `import` and `await import().

## 4. User-Facing Features — [Functional]

**Working:** `repatch fix <url> -i "issue"`, `repatch reproduce`, `repatch verify`, `repatch explore`, `repatch check`, `repatch configure`, `repatch pr <url> --fix`

**NEW:** `repatch fix <url> -i "issue" --budget 0.50` — cost tracking with budget enforcement

**Missing (High Value):**
- **Parallel multi-issue** — single issue per run
- **Local-only mode improvements** — Docker fallback works but not seamless
- **Issue triage from GitHub** — only single issue URL, no "fix all good-first-issues"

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

**Gaps:**
- No architecture diagram (mermaid/excalidraw)
- No API reference for extending tools/steps
- No contributing guide
- No troubleshooting guide

## 7. Security and Guardrails — [Functional]

**Input Validation:** Path traversal check in `machine.ts:119-125`. **NEW:** CLI-level validation on `--issue` and `--hint` via `validateUserInput()` — rejects oversized (>10KB), binary, control-char, or injection-pattern inputs.

**Secrets:** `.repatch.yaml` template has empty keys. Config loader reads from env. **COMPLETE:** All 4 providers (OpenAI, Anthropic, GeminiAPI, Mimo) use `safeLogError()` — API keys, tokens, secrets redacted in error logs.

**Dependencies:** **CI INTEGRATED** — GitHub Actions workflow runs `npm audit --audit-level=high` on push/PR. SBOM generation via CycloneDX on every build. 3 remaining low/moderate vulns (esbuild, uuid via dockerode).

**Permission Boundaries:** Agent can run arbitrary commands in container, write any file in repo. No sandbox escape protection beyond Docker.

**Prompt Injection:** **MITIGATED** — Created `src/utils/sanitize.ts` with `sanitizeForPrompt()`, `validateUserInput()`, `wrapUserData()`. All 5 orchestrator steps (UNDERSTAND, EXPLORE, PLAN, EXECUTE, SUBMIT) now wrap user data in explicit delimiters (`<<<LABEL_START>>>`/`<<<LABEL_END>>>`). 10 injection patterns neutralized. 28 tests added.

---

## Priority Decision

**Top Priority: Code Quality — Dead Code Removal, Consistent Logging, Type Safety**

**Reasoning:**
1. **Foundation for velocity** — Clean codebase makes all future features easier and safer to implement
2. **Dead code removal** — `review-agent.ts` (25KB) is unused by main CLI; removing reduces cognitive load
3. **Consistent logging** — Mix of `console.log` and `logger` across steps makes debugging harder
4. **Type safety** — `any` in tool handlers and mocks; tightening catches regressions

**Runner-up: User-Facing Features** — parallel multi-issue, local-only mode improvements, issue triage from GitHub

**Runner-up: Documentation** — architecture diagram, API reference, contributing guide, troubleshooting guide