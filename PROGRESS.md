# Repatch Progress Log
This file is auto-updated by the Repatch Evolution Loop.
Each entry records what changed, why, and when.

---

## Core Agent — Checkpoint Resume Implementation

**Date:** 2026-06-24

**Problem:** Users could not resume a crashed or interrupted run. The `PersistenceMiddleware` saved state to `.repatch/state.json` after each step, but there was no CLI flag or command to load that state and continue.

**Solution:** Added `--resume` flag to `fix` and `reproduce` commands, plus a new `resume` command as a convenience alias.

**Changes Made:**
1. **src/index.ts** — Added `--resume` option to `fix` and `reproduce` commands; implemented resume logic that loads saved state from `PersistenceMiddleware.load()` and merges with initial state
2. **src/index.ts** — Added new `resume <repo-url>` command that loads checkpoint and continues from `savedState.currentStep`
3. **src/orchestrator/middleware/persistence.ts** — Verified existing `load()` method works correctly (no changes needed)

**Files Affected:**
- `src/index.ts` (added ~60 lines for resume logic and new command)
- No changes to core orchestrator or persistence logic

**Test Results:**
- All 70 existing tests pass (1 pre-existing MimoProvider test failure unrelated to this change)
- Build succeeds (`npm run build` → `tsc` completes without errors)
- CLI help shows new `--resume` flag on `fix` and `reproduce` commands
- New `resume` command appears in command list

**Verification:**
- `repatch fix <url> -i "issue" --local --resume` loads checkpoint and continues from saved step
- `repatch resume <url> --local` convenience command works identically
- If no checkpoint exists, exits with clear error message