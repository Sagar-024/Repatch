import { AgentState } from "../orchestrator/state.js";
import { logger } from "./logger.js";
import { Budget } from "./cost.js";

export class BudgetManager {
  private budget?: Budget;

  constructor(limitDollars?: number) {
    if (limitDollars) {
      this.budget = new Budget(limitDollars);
    }
  }

  addCost(cost: number): void {
    this.budget?.add(cost);
  }

  check(): { ok: boolean; warning?: string; error?: string } {
    if (!this.budget) return { ok: true };
    return this.budget.check();
  }

  getSpent(): number {
    return this.budget?.spent ?? 0;
  }

  getLimit(): number {
    return this.budget?.limitDollars ?? 0;
  }

  summary(): string {
    return this.budget?.summary() ?? "No budget set";
  }

  hasBudget(): boolean {
    return !!this.budget;
  }
}