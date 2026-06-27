import { AgentState, Step } from "../state.js";
import { BaseStep, StepDependencies, StepResult } from "./base.js";
import { createProvider, LLMMessage } from "../../inference/provider.js";
import { getToolsForLLM } from "../../inference/provider.js";
import { detectLintCommand, detectFormatCommand } from "../../sandbox/lint.js";
import { logger } from "../../utils/logger.js";

export class VerifyStep implements BaseStep {
  readonly name: Step = "VERIFY";

  constructor(private deps: StepDependencies) {}

  async execute(state: AgentState): Promise<StepResult> {
    const provider = createProvider({ model: this.deps.model });
    const tools = await getToolsForLLM();

    const systemPrompt = `You are verifying that the fix works.

REPO PATH: ${state.repoPath}

MAP OF TRUTH (File Tree):
${state.fileTree || "Not available"}

### MISSION:
1. You MUST run the tests to verify the fix. Use the MAP OF TRUTH to find the correct test files.
2. Use 'run_command' to execute the reproduction test or any other relevant tests.
3. If tests fail, you must analyze why.
4. You are NOT finished until you have proof that the fix works.

### IMPORTANT:
Before every tool call, you MUST provide a "monologue" explaining your hypothesis and your next action.

Use run_command to verify the fix. Respond with JSON tool calls. The text content before the tool calls will be treated as your monologue.`;

    const messages: LLMMessage[] = [
      { role: "system" as const, content: systemPrompt },
      { role: "user" as const, content: "Verify that the fix works by running tests or the application." }
    ];

    let iterations = 0;
    let testsPassed = false;
    let lastResponse: any = null;

    while (iterations < this.deps.maxIterations) {
      const response = await provider.complete(messages, tools);
      this.deps.onLLMResponse?.(response);
      lastResponse = response;
      
      if (response.content) {
        state.monologue = response.content;
        logger.debug(`Thought: ${state.monologue}`);
      }

      if (!response.toolCalls || response.toolCalls.length === 0) break;

      messages.push({
        role: "assistant" as const,
        content: response.content || "",
        toolCalls: response.toolCalls
      });

      for (const toolCall of response.toolCalls) {
        logger.debug(`Tool: ${toolCall.name}`);
        const result = await this.deps.executeTool(toolCall, state);

        messages.push({
          role: "tool" as const,
          name: toolCall.name,
          toolCallId: toolCall.id,
          content: JSON.stringify(result)
        });

        if (toolCall.name === "run_command") {
          const cmdResult = result as { stdout: string; stderr: string; exitCode: number };
          if (cmdResult.exitCode === 0) {
            testsPassed = true;
            state.verificationSuccessOutput = `STDOUT:\n${cmdResult.stdout}\nSTDERR:\n${cmdResult.stderr}`;
          }
        }
      }
      iterations++;
    }

    // Automatic Style Compliance & Linter Verification
    if (testsPassed) {
      // 1. Auto-Format
      const formatCmd = detectFormatCommand(state.repoPath);
      if (formatCmd) {
        logger.debug(`Running formatter: ${formatCmd}`);
        await this.deps.executeTool({
          id: `verify_fmt_${Date.now()}`,
          name: "run_command",
          arguments: { cmd: formatCmd, imageTag: this.deps.sandboxImageTag || "repatch-sandbox:latest" }
        }, state);
      }

      // 2. Lint Check
      const lintCmd = detectLintCommand(state.repoPath);
      if (lintCmd) {
        logger.debug(`Running linter: ${lintCmd}`);
        const lintResult = await this.deps.executeTool({
          id: `verify_lint_${Date.now()}`,
          name: "run_command",
          arguments: { cmd: lintCmd, imageTag: this.deps.sandboxImageTag || "repatch-sandbox:latest" }
        }, state) as { stdout: string; stderr: string; exitCode: number };

        state.lintOutput = `STDOUT:\n${lintResult.stdout}\nSTDERR:\n${lintResult.stderr}`;

        if (lintResult.exitCode !== 0) {
          logger.warn("Linting failed. Backtracking to PLAN.");
          state.errorLogs.push(`Linting failed: ${lintResult.stderr}`);
          return {
            nextStep: "PLAN",
            state,
            cost: lastResponse?.cost
          };
        }
        logger.debug("Linting passed.");
      } else {
        logger.info("No linter detected.");
      }
    }

    state.history.push({
      step: this.name,
      action: "Verified fix",
      result: testsPassed ? "Tests passed" : "Tests failed",
      timestamp: Date.now()
    });

    return {
      nextStep: "SUBMIT",
      state,
      cost: lastResponse?.cost
    };
  }
}
