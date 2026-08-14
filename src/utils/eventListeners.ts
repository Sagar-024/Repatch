import { eventBus, EventName } from "./eventBus.js";
import { logger } from "./logger.js";

export function setupDefaultEventListeners(): () => void {
  const unsubscribers: Array<() => void> = [];

  // Step events
  unsubscribers.push(
    eventBus.on("step:start", ({ step }) => {
      logger.start(`Step: ${step}`);
    })
  );

  unsubscribers.push(
    eventBus.on("step:end", ({ step, durationMs, cost }) => {
      const costStr = cost !== undefined ? `, cost: ${cost.toFixed(6)}` : "";
      logger.succeed(`${step} completed in ${durationMs}ms${costStr}`);
    })
  );

  unsubscribers.push(
    eventBus.on("step:error", ({ step, error, durationMs }) => {
      logger.fail(`${step} failed after ${durationMs}ms: ${error.message}`);
    })
  );

  // Tool events
  unsubscribers.push(
    eventBus.on("tool:call", ({ toolName }) => {
      logger.debug(`Tool call: ${toolName}`);
    })
  );

  unsubscribers.push(
    eventBus.on("tool:result", ({ toolName, durationMs }) => {
      logger.debug(`Tool ${toolName} completed in ${durationMs}ms`);
    })
  );

  unsubscribers.push(
    eventBus.on("tool:error", ({ toolName, error, durationMs }) => {
      logger.warn(`Tool ${toolName} failed after ${durationMs}ms: ${error.message}`);
    })
  );

  // Budget events
  unsubscribers.push(
    eventBus.on("budget:warning", ({ message }) => {
      logger.warn(`Budget: ${message}`);
    })
  );

  unsubscribers.push(
    eventBus.on("budget:exceeded", ({ spent, limit }) => {
      logger.fail(`Budget exceeded: ${spent.toFixed(4)} / ${limit.toFixed(4)}`);
    })
  );

  // Run events
  unsubscribers.push(
    eventBus.on("run:start", ({ repoUrl, issueText }) => {
      logger.info(`Starting run for ${repoUrl}`);
      logger.info(`Issue: ${issueText.slice(0, 100)}...`);
    })
  );

  unsubscribers.push(
    eventBus.on("run:end", ({ durationMs }) => {
      logger.succeed(`Run completed in ${durationMs}ms`);
    })
  );

  unsubscribers.push(
    eventBus.on("run:error", ({ error, durationMs }) => {
      logger.fail(`Run failed after ${durationMs}ms: ${error.message}`);
    })
  );

  // Return cleanup function
  return () => {
    for (const unsubscribe of unsubscribers) {
      unsubscribe();
    }
  };
}

export function setupMetricsEventListener(): { 
  getMetrics: () => { 
    steps: Record<string, { count: number; totalMs: number; errors: number }>;
    tools: Record<string, { count: number; totalMs: number; errors: number }>;
    budget: { warnings: number; exceeded: number };
  };
  reset: () => void;
} {
  const metrics = {
    steps: {} as Record<string, { count: number; totalMs: number; errors: number }>,
    tools: {} as Record<string, { count: number; totalMs: number; errors: number }>,
    budget: { warnings: 0, exceeded: 0 }
  };

  eventBus.on("step:end", ({ step, durationMs }) => {
    if (!metrics.steps[step]) {
      metrics.steps[step] = { count: 0, totalMs: 0, errors: 0 };
    }
    metrics.steps[step].count++;
    metrics.steps[step].totalMs += durationMs;
  });

  eventBus.on("step:error", ({ step }) => {
    if (!metrics.steps[step]) {
      metrics.steps[step] = { count: 0, totalMs: 0, errors: 0 };
    }
    metrics.steps[step].errors++;
  });

  eventBus.on("tool:result", ({ toolName, durationMs }) => {
    if (!metrics.tools[toolName]) {
      metrics.tools[toolName] = { count: 0, totalMs: 0, errors: 0 };
    }
    metrics.tools[toolName].count++;
    metrics.tools[toolName].totalMs += durationMs;
  });

  eventBus.on("tool:error", ({ toolName }) => {
    if (!metrics.tools[toolName]) {
      metrics.tools[toolName] = { count: 0, totalMs: 0, errors: 0 };
    }
    metrics.tools[toolName].errors++;
  });

  eventBus.on("budget:warning", () => {
    metrics.budget.warnings++;
  });

  eventBus.on("budget:exceeded", () => {
    metrics.budget.exceeded++;
  });

  return {
    getMetrics: () => ({ ...metrics }),
    reset: () => {
      metrics.steps = {};
      metrics.tools = {};
      metrics.budget = { warnings: 0, exceeded: 0 };
    }
  };
}