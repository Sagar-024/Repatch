# Architecture Overview

This document describes the high-level architecture of Repatch, an autonomous bug-fixing agent.

---

## System Context

```mermaid
flowchart TB
    User[User / CLI] -->|repo-url + issue| Orchestrator
    Orchestrator -->|LLM calls| InferenceLayer
    Orchestrator -->|tool exec| SandboxLayer
    Orchestrator -->|PR creation| GitHubAdapter
    Orchestrator -->|state| Persistence

    subgraph InferenceLayer
        OpenAI[OpenAI]
        Anthropic[Anthropic]
        Gemini[Gemini API / CLI]
        Mimo[Mimo OpenGateway]
    end

    subgraph SandboxLayer
        Nixpacks[Nixpacks Detection]
        Docker[Docker Container]
        Local[Local Fallback]
    end
```

---

## Orchestrator State Machine

```mermaid
stateDiagram-v2
    [*] --> UNDERSTAND
    UNDERSTAND --> EXPLORE
    EXPLORE --> REPRODUCE
    REPRODUCE --> PLAN
    PLAN --> EXECUTE
    EXECUTE --> VERIFY
    VERIFY --> SUBMIT
    SUBMIT --> [*]

    VERIFY --> PLAN: tests/lint fail
    EXECUTE --> PLAN: edit fails
    REPRODUCE --> EXPLORE: no reproduction found
```

**Steps:**
- **UNDERSTAND** — Parse issue, build file tree (Map of Truth), identify entry points
- **EXPLORE** — LLM-guided search for relevant files using grep/read tools
- **REPRODUCE** — Generate minimal failing test case
- **PLAN** — Create surgical fix plan with line-level changes
- **EXECUTE** — Apply fixes via fuzzy surgical matching
- **VERIFY** — Run tests + linters in sandbox
- **SUBMIT** — Open PR with engineering narrative

---

## Inference Layer

```mermaid
classDiagram
    class LLMProvider {
        <<interface>>
        +complete(prompt, tools) LLMResponse
        +streamComplete(prompt, tools) AsyncGenerator
    }
    
    class OpenAIProvider {
        +complete()
        +streamComplete()
        -transformTools()
    }
    
    class AnthropicProvider {
        +complete()
        +streamComplete()
        -transformTools()
    }
    
    class GeminiProvider {
        +complete()
        +streamComplete()
        -transformTools()
    }
    
    class MimoProvider {
        +complete()
        +streamComplete()
        -transformTools()
    }
    
    LLMProvider <|-- OpenAIProvider
    LLMProvider <|-- AnthropicProvider
    LLMProvider <|-- GeminiProvider
    LLMProvider <|-- MimoProvider
```

**Common features across providers:**
- Automatic retry with exponential backoff
- Token cost calculation per response
- Secret redaction in error logs (`safeLogError()`)
- Prompt injection sanitization on user data

---

## Sandbox Layer

```mermaid
flowchart LR
    Cmd[run_command / run_local_command] --> Detector{Local Mode?}
    Detector -->|Yes| LocalRunner
    Detector -->|No| DockerRunner
    
    LocalRunner --> Nixpacks[Language Detection]
    Nixpacks --> DepInstall[Auto Dependency Install]
    DepInstall --> Exec[Execute in Repo Dir]
    
    DockerRunner --> Build[Build Image via Nixpacks]
    Build --> Run[Run in Container]
```

**Execution modes:**
- **Docker** (default) — Isolated, reproducible, requires Docker daemon
- **Local** (`--local` flag) — Native execution using host toolchain, Nixpacks detection, auto `npm install`/`pip install`/etc.

---

## Tool Registry

```mermaid
classDiagram
    class Tool {
        <<interface>>
        +name: string
        +description: string
        +schema: ZodSchema
        +execute(args, context) ToolResult
    }
    
    class FileTools {
        +list_files
        +read_file
        +write_file
        +edit_file
    }
    
    class SearchTools {
        +grep_search
    }
    
    class ExecTools {
        +run_command
        +run_local_command
        +create_reproduction_test
    }
    
    Tool <|-- FileTools
    Tool <|-- SearchTools
    Tool <|-- ExecTools
```

**Available tools by step:**

| Step | Tools |
|------|-------|
| UNDERSTAND | `list_files` |
| EXPLORE | `list_files`, `read_file`, `grep_search` |
| REPRODUCE | `list_files`, `read_file`, `grep_search`, `run_command`, `create_reproduction_test` |
| PLAN | `list_files`, `read_file`, `grep_search` |
| EXECUTE | `read_file`, `edit_file`, `write_file` |
| VERIFY | `run_command`, `list_files` |
| SUBMIT | `read_file`, `run_command` |

---

## Persistence & Resume

```mermaid
sequenceDiagram
    participant User
    participant Orchestrator
    participant Persistence
    participant Checkpoint
    
    Orchestrator->>Persistence: Save after each step
    Persistence->>Checkpoint: Write .repatch-checkpoint.json
    
    User->>Orchestrator: repatch fix --resume
    Orchestrator->>Checkpoint: Load checkpoint
    Orchestrator->>Orchestrator: Restore state
    Orchestrator->>Orchestrator: Resume from saved step
```

---

## Data Flow: Fix Loop

```mermaid
flowchart TD
    Input[Repo URL + Issue] --> Understand
    Understand -->|File Tree + Context| Explore
    Explore -->|Visited Files| Reproduce
    Reproduce -->|Failing Test| Plan
    Plan -->|Fix Plan| Execute
    Execute -->|Edits Applied| Verify
    Verify -->|Tests Pass| Submit
    Verify -->|Tests Fail| Plan
    Execute -->|Edit Fail| Plan
    Submit -->|PR URL| Output
```

---

## Key Design Decisions

1. **Strategy Pattern for Steps** — Each step is a self-contained class with its own prompt and tool subset. Easy to add/modify steps.
2. **Map of Truth** — File tree generated upfront in UNDERSTAND step. Grounds LLM, prevents path hallucinations.
3. **Fuzzy Surgical Matching** — EXECUTE step uses normalized sliding window search when LLM's edit snippet doesn't exactly match source.
4. **Path Traversal Protection** — All write operations validated to stay within repo directory.
5. **Provider Interface** — All 4 LLM providers implement common `LLMProvider` interface. Adding new providers = one new class.
6. **Middleware Pattern** — `PersistenceMiddleware` intercepts state transitions for checkpointing without coupling to steps.
7. **Tool Registry** — Centralized tool definitions with Zod schemas. Tools declare which steps they're available in.

---

## Extensibility Points (Future)

| Extension | Location | Description |
|-----------|----------|-------------|
| Custom Steps | `src/orchestrator/steps/` | Implement `Step` interface, register in `machine.ts` |
| Custom Tools | `src/tools/registry.ts` | Add to `toolRegistry`, declare `availableInSteps` |
| New LLM Provider | `src/inference/provider.ts` | Implement `LLMProvider` interface |
| Custom Sandbox | `src/sandbox/` | Implement `SandboxExecutor` interface |
| Event Hooks | *(not yet implemented)* | Planned: `onStepStart`, `onToolCall`, `onError` |

---

## File Structure

```
src/
├── index.ts                      # CLI entry point
├── orchestrator/
│   ├── machine.ts                # State machine + middleware
│   └── steps/
│       ├── base.ts               # Step interface + dependencies
│       ├── understand.ts
│       ├── explore.ts
│       ├── reproduce.ts
│       ├── plan.ts
│       ├── execute.ts
│       ├── verify.ts
│       └── submit.ts
├── inference/
│   ├── provider.ts               # LLMProvider interface + base
│   ├── openai-provider.ts
│   ├── anthropic-provider.ts
│   ├── gemini-provider.ts
│   └── mimo-provider.ts
├── sandbox/
│   ├── docker.ts                 # Docker execution
│   └── local.ts                  # Local execution (Nixpacks)
├── tools/
│   ├── registry.ts               # Tool definitions + registry
│   └── index.ts                  # Tool implementations
├── adapters/
│   └── github.ts                 # GitHub API (issues, PRs)
├── utils/
│   ├── sanitize.ts               # Prompt injection defense
│   ├── redact.ts                 # Secret redaction
│   ├── cost.ts                   # Token cost tracking
│   └── logger.ts                 # Consistent logging
└── config.ts                     # Zod config schema
```