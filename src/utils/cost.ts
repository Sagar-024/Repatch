export interface Usage {
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
}

export interface ModelPricing {
  inputPer1M: number;
  outputPer1M: number;
}

const MODEL_PRICING: Record<string, ModelPricing> = {
  "gpt-4o": { inputPer1M: 5.00, outputPer1M: 15.00 },
  "gpt-4o-mini": { inputPer1M: 0.15, outputPer1M: 0.60 },
  "claude-3.5-sonnet": { inputPer1M: 3.00, outputPer1M: 15.00 },
  "claude-3-5-sonnet-latest": { inputPer1M: 3.00, outputPer1M: 15.00 },
  "gemini-1.5-pro": { inputPer1M: 1.25, outputPer1M: 5.00 },
  "gemini-1.5-flash": { inputPer1M: 0.075, outputPer1M: 0.30 },
  "mimo-v2.5-pro": { inputPer1M: 2.00, outputPer1M: 8.00 },
  "gemini-cli": { inputPer1M: 0.00, outputPer1M: 0.00 },
};

export function calculateCost(usage: Usage, model: string): number {
  const normalizedModel = model.toLowerCase();
  let pricing: ModelPricing | undefined;

  for (const [key, value] of Object.entries(MODEL_PRICING)) {
    if (normalizedModel.includes(key.toLowerCase())) {
      pricing = value;
      break;
    }
  }

  if (!pricing) {
    return 0;
  }

  const inputCost = (usage.promptTokens / 1_000_000) * pricing.inputPer1M;
  const outputCost = (usage.completionTokens / 1_000_000) * pricing.outputPer1M;

  return inputCost + outputCost;
}

export function formatCost(cost: number): string {
  if (cost < 0.001) {
    return `$${cost.toFixed(6)}`;
  }
  if (cost < 0.01) {
    return `$${cost.toFixed(4)}`;
  }
  return `$${cost.toFixed(2)}`;
}

export class Budget {
  private totalSpent = 0;
  private readonly limit: number;
  private readonly warnThreshold = 0.8;

  constructor(limitDollars: number) {
    this.limit = limitDollars;
  }

  get spent(): number {
    return this.totalSpent;
  }

  get limitDollars(): number {
    return this.limit;
  }

  get remaining(): number {
    return Math.max(0, this.limit - this.totalSpent);
  }

  get percentageUsed(): number {
    if (this.limit === 0) return 0;
    return this.totalSpent / this.limit;
  }

  get isExhausted(): boolean {
    return this.totalSpent >= this.limit;
  }

  get isWarning(): boolean {
    return this.percentageUsed >= this.warnThreshold;
  }

  add(cost: number): void {
    this.totalSpent += cost;
  }

  check(): { ok: boolean; warning?: string; error?: string } {
    if (this.isExhausted) {
      return { ok: false, error: `Budget exceeded: ${formatCost(this.totalSpent)} / ${formatCost(this.limit)}` };
    }
    if (this.isWarning) {
      return { ok: true, warning: `Budget at ${Math.round(this.percentageUsed * 100)}%: ${formatCost(this.totalSpent)} / ${formatCost(this.limit)}` };
    }
    return { ok: true };
  }

  summary(): string {
    return `Total cost: ${formatCost(this.totalSpent)} / ${formatCost(this.limit)} (${Math.round(this.percentageUsed * 100)}%)`;
  }
}