
import { AgentState, Step, HistoryEntry, createInitialState } from "./state.js";
import { getDefaultModel, ToolCall, LLMResponse } from "../inference/provider.js";
import { getTool, setLocalContext, getLocalContext } from "../tools/registry.js";
import { logger } from "../utils/logger.js";
import { eventBus } from "../utils/eventBus.js";
import { pluginRegistry } from "../plugins/registry.js";
import { validateToolCall, executeWithTimeout } from "../utils/toolValidation.js";
import * as fs from "fs";
import * as path from "path";
import { Budget, formatCost } from "../utils/cost.js";
import { setupLocalEnvironment } from "../sandbox/local.js";

import { BaseStep, StepDependencies } from "./steps/base.js";
import { UnderstandStep } from "./steps/understand.js";
import { ExploreStep } from "./steps/explore.js";
import { ReproduceStep } from "./steps/reproduce.js";
import { PlanStep } from "./steps/plan.js";
import { ExecuteStep } from "./steps/execute.js";
import { VerifyStep } from "./steps/verify.js";
import { SubmitStep } from "./steps/submit.js";

import { PersistenceMiddleware } from "./middleware/persistence.js";

export interface StateMachine {
  transition(state: AgentState): Promise<AgentState>;
}

export class Orchestrator implements StateMachine {
  private model: string;
  private maxIterationsPerStep: number;
  private persistence?: PersistenceMiddleware;
  private isLocal: boolean;
  private budget?: Budget;
  private localContextInitialized = false;
  private sandboxImageTag: string;
  private startTime: number;
  private toolTimeout: number;

  constructor(model?: string, options: { 
    maxIterationsPerStep?: number; 
    isLocal?: boolean; 
    budget?: number; 
    sandboxImageTag?: string;
    toolTimeout?: number;
  } = {}) {
    this.model = model || getDefaultModel();
    this.maxIterationsPerStep = options.maxIterationsPerStep || 5;
    this.isLocal = options.isLocal || false;
    this.sandboxImageTag = options.sandboxImageTag || "repatch-sandbox:latest";
    this.toolTimeout = options.toolTimeout || 300000; // 5 minutes default
    if (options.budget) {
      this.budget = new Budget(options.budget);
    }
    this.startTime = Date.now();
  }

  private async ensureLocalContext(repoPath: string): Promise<void> {
    if (!this.isLocal || this.localContextInitialized) return;
    
    logger.start(`Setting up local execution environment...`);
    const context = await setupLocalEnvironment(repoPath);
    setLocalContext(context);
    this.localContextInitialized = true;
    logger.succeed(`Local environment ready (${context.plan.language})`);
  }

  private checkBudget(): { ok: boolean; warning?: string; error?: string } {
    if (!this.budget) return { ok: true };
    const result = this.budget.check();
    if (result.warning) {
      logger.warn(result.warning);
      eventBus.emit("budget:warning", { 
        message: result.warning, 
        spent: this.budget.spent, 
        limit: this.budget.limitDollars 
      });
    }
    if (result.error) {
      logger.fail(result.error);
      eventBus.emit("budget:exceeded", { 
        spent: this.budget.spent, 
        limit: this.budget.limitDollars 
      });
    }
    return result;
  }

  private initPersistence(repoPath: string) {
    if (!this.persistence) {
      this.persistence = new PersistenceMiddleware(repoPath);
    }
  }

  private getStep(step: Step): BaseStep {
    const deps: StepDependencies = {
      model: this.model,
      maxIterations: this.maxIterationsPerStep,
      isLocal: this.isLocal,
      executeTool: (toolCall, state) => this.executeTool(toolCall, { repoPath: state.repoPath }, state),
      onLLMResponse: (response) => {
        if (response.cost !== undefined) {
          this.budget?.add(response.cost);
        }
      }
    };

    // Check plugin registry first for custom steps
    const pluginStep = pluginRegistry.getStep(step);
    if (pluginStep) {
      return pluginStep.createStep(deps);
    }

    switch (step) {
      case "UNDERSTAND": return new UnderstandStep(deps);
      case "EXPLORE": return new ExploreStep(deps);
      case "REPRODUCE": return new ReproduceStep(deps);
      case "PLAN": return new PlanStep(deps);
      case "EXECUTE": return new ExecuteStep(deps);
      case "VERIFY": return new VerifyStep(deps);
      case "SUBMIT": return new SubmitStep(deps);
      default: throw new Error(`Unknown step: ${step}`);
    }
  }

  async transition(state: AgentState): Promise<AgentState> {
    this.initPersistence(state.repoPath);
    const stepName = state.currentStep;
    const stepStartTime = Date.now();
    
    await eventBus.emit("step:start", { step: stepName, state });

    logger.info(`Step: ${stepName}`);

    try {
      const step = this.getStep(stepName);
      const result = await step.execute(state);
      state = result.state;
      state.currentStep = result.nextStep;
      if (result.cost !== undefined) {
        state.totalCost += result.cost;
      }

      if (this.persistence) {
        await this.persistence.save(state);
        // checkpointFile is private, so we'll construct the path
        await eventBus.emit("checkpoint:save", { state, path: `${state.repoPath}/.repatch/state.json` });
      }
      
      await eventBus.emit("step:end", { 
        step: stepName, 
        state, 
        durationMs: Date.now() - stepStartTime, 
        cost: result.cost 
      });

      return state;
    } catch (error) {
      const err = error instanceof Error ? error : new Error(String(error));
      logger.fail(`Error in ${stepName}: ${err.message}`);
      state.errorLogs.push(`Error in ${stepName}: ${err.message}`);
      
      await eventBus.emit("step:error", { 
        step: stepName, 
        state, 
        error: err, 
        durationMs: Date.now() - stepStartTime 
      });

      return state;
    }
  }

  private async executeTool(toolCall: ToolCall, context: { repoPath: string }, state: AgentState): Promise<unknown> {
    const toolStartTime = Date.now();
    
    await eventBus.emit("tool:call", { 
      toolName: toolCall.name, 
      args: toolCall.arguments, 
      state 
    });

    // In local mode, redirect run_command to run_local_command
    if (this.isLocal && toolCall.name === "run_command") {
      const localTool = getTool("run_local_command");
      if (localTool) {
        const args = { ...toolCall.arguments, repoPath: context.repoPath };
        logger.debug(`Args (local): ${JSON.stringify(args).slice(0, 100)}...`);
        const result = await this.executeToolWithTimeout(localTool, args, toolCall.name, toolStartTime);
        return result;
      }
    }

    const tool = getTool(toolCall.name);
    if (!tool) {
      const error = { error: `Tool not found: ${toolCall.name}` };
      await eventBus.emit("tool:error", { 
        toolName: toolCall.name, 
        error: new Error(`Tool not found: ${toolCall.name}`), 
        durationMs: Date.now() - toolStartTime 
      });
      return error;
    }

    // Validate tool call arguments against schema
    const validation = validateToolCall(toolCall, tool);
    if (!validation.valid) {
      const err = new Error(validation.error!);
      await eventBus.emit("tool:error", { 
        toolName: toolCall.name, 
        error: err, 
        durationMs: Date.now() - toolStartTime 
      });
      return { error: validation.error };
    }

    const args: Record<string, unknown> = { ...toolCall.arguments };
    logger.debug(`Args: ${JSON.stringify(args).slice(0, 100)}...`);

    const resolvePath = (p: string): string => {
      if (!p) return p;
      let normalized = p;
      if (p.startsWith("/C:/")) normalized = p.slice(1);
      else if (p.startsWith("/c/")) normalized = "C:" + p.slice(2);
      
      if (path.isAbsolute(normalized)) {
        return normalized;
      }
      return path.resolve(context.repoPath, normalized);
    };

    if (toolCall.name === "list_files") {
      args.dirPath = resolvePath(args.dirPath as string || context.repoPath);
    }
    if (toolCall.name === "grep_search") {
      args.dirPath = resolvePath(args.dirPath as string || context.repoPath);
    }
    if (toolCall.name === "read_file") {
      args.filePath = resolvePath(args.filePath as string);
    }
    if (toolCall.name === "edit_file" && args.filePath) {
      args.filePath = resolvePath(args.filePath as string);
    }

    if ((toolCall.name === "write_file" || toolCall.name === "edit_file") && args.filePath) {
      const resolved = path.resolve(args.filePath as string);
      const repoRoot = path.resolve(context.repoPath);
      if (!resolved.startsWith(repoRoot + path.sep) && resolved !== repoRoot) {
        const error = { error: `Path traversal denied: "${resolved}" is outside the repository directory "${repoRoot}"` };
        await eventBus.emit("tool:error", { 
          toolName: toolCall.name, 
          error: new Error(`Path traversal denied`), 
          durationMs: Date.now() - toolStartTime 
        });
        return error;
      }
    }
    if (toolCall.name === "create_reproduction_test" && args.dirPath) {
      args.dirPath = resolvePath(args.dirPath as string);
    }
    if (toolCall.name === "run_command") {
      args.repoPath = context.repoPath;
    }

    if (toolCall.name === "write_file") {
      const result = await this.handleWriteFile(args);
      await eventBus.emit("tool:result", { 
        toolName: toolCall.name, 
        result, 
        durationMs: Date.now() - toolStartTime 
      });
      return result;
    }

    try {
      const result = await this.executeToolWithTimeout(tool, args, toolCall.name, toolStartTime);
      
      if (toolCall.name === "read_file" && args.filePath) {
        const fp = args.filePath as string;
        if (!state.visitedFiles.includes(fp)) {
          state.visitedFiles.push(fp);
        }
      }

      if (toolCall.name === "grep_search" && result && typeof result === "object") {
        const grepResult = result as { matches?: Array<{ file: string }> };
        if (grepResult.matches && Array.isArray(grepResult.matches)) {
          for (const match of grepResult.matches) {
            const fp = resolvePath(match.file);
            if (!state.visitedFiles.includes(fp)) {
              state.visitedFiles.push(fp);
            }
          }
        }
      }

      if (toolCall.name === "edit_file" || toolCall.name === "write_file") {
        state.fixPatch = (state.fixPatch || "") + `\n${toolCall.name}: ${JSON.stringify(toolCall.arguments)}`;
      }
      
      return result;
    } catch (error) {
      const err = error instanceof Error ? error : new Error(String(error));
      await eventBus.emit("tool:error", { 
        toolName: toolCall.name, 
        error: err, 
        durationMs: Date.now() - toolStartTime 
      });
      return { error: String(error) };
    }
  }

  private async executeToolWithTimeout(
    tool: { handler: (args: any) => Promise<any>; name: string },
    args: Record<string, unknown>,
    toolName: string,
    toolStartTime: number
  ): Promise<unknown> {
    const promise = tool.handler(args);
    const result = await executeWithTimeout(promise, this.toolTimeout, toolName);
    
    await eventBus.emit("tool:result", { 
      toolName, 
      result, 
      durationMs: Date.now() - toolStartTime 
    });

    return result;
  }

  private async handleWriteFile(args: Record<string, unknown>): Promise<{ success: boolean; path?: string; error?: string }> {
    const filePath = args.filePath as string;
    const content = args.content as string;

    if (!filePath || content === undefined) {
      return { success: false, error: "Missing filePath or content" };
    }

    try {
      const dir = path.dirname(filePath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      fs.writeFileSync(filePath, content, "utf-8");
      return { success: true, path: filePath };
    } catch (error) {
      return { success: false, error: String(error) };
    }
  }

  async run(state: AgentState): Promise<AgentState> {
    const runStartTime = Date.now();
    
    await eventBus.emit("run:start", { 
      repoUrl: state.repoUrl, 
      issueText: state.issueText, 
      isLocal: this.isLocal 
    });

    logger.info(`Starting Autonomous PR Fixer`);
    logger.info(`Repo: ${state.repoUrl}`);
    logger.info(`Issue: ${state.issueText.slice(0, 80)}...`);
    logger.info(`Mode: ${this.isLocal ? "Local execution" : "Docker sandbox"}`);

    if (this.budget) {
      logger.info(`Budget: ${formatCost(this.budget.limitDollars)}`);
    }

    // Initialize local execution environment if needed
    if (this.isLocal) {
      await this.ensureLocalContext(state.repoPath);
    }

    const { generateFileTree } = await import("./utils.js");
    logger.start(`Generating Map of Truth...`);
    state.fileTree = generateFileTree(state.repoPath);
    logger.succeed(`Map of Truth generated.`);

    const maxSteps = 20;
    let stepCount = 0;

    while (stepCount < maxSteps) {
      const budgetCheck = this.checkBudget();
      if (!budgetCheck.ok) {
        logger.fail(budgetCheck.error!);
        state.errorLogs.push(budgetCheck.error!);
        
        await eventBus.emit("budget:exceeded", { 
          spent: this.budget!.spent, 
          limit: this.budget!.limitDollars 
        });
        break;
      }

      const currentStepName = state.currentStep;
      state = await this.transition(state);
      stepCount++;

      // SUBMIT transitions to itself when done
      if (currentStepName === "SUBMIT" && state.currentStep === "SUBMIT") {
        break;
      }
      
      if (state.errorLogs.length > 10) {
        logger.fail("Too many errors, halting.");
        break;
      }
    }

    if (this.budget) {
      logger.info(this.budget.summary());
    }

    await eventBus.emit("run:end", { 
      state, 
      durationMs: Date.now() - runStartTime 
    });

    return state;
  }
}

export function createOrchestrator(model?: string): Orchestrator {
  return new Orchestrator(model);
}