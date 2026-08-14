import { Plugin, createPlugin, StepPlugin, ToolPlugin, ProviderPlugin } from "../plugins/registry.js";
import { BaseStep, StepDependencies, StepResult } from "../orchestrator/steps/base.js";
import { Step, AgentState } from "../orchestrator/state.js";
import { Tool } from "../tools/registry.js";
import { LLMProvider } from "../inference/interfaces.js";
import { logger } from "../utils/logger.js";

// Example: Custom Lint Step Plugin
export const customLintStepPlugin: StepPlugin = {
  name: "CUSTOM_LINT",
  createStep: (deps: StepDependencies) => {
    return class CustomLintStep implements BaseStep {
      readonly name = "CUSTOM_LINT" as Step;

      async execute(state: AgentState): Promise<StepResult> {
        logger.info("Running custom lint step...");
        // Custom linting logic here
        return {
          nextStep: "VERIFY" as Step,
          state,
          cost: 0
        };
      }
};
  }
};

// Example: Slack Notification Tool Plugin
export const slackToolPlugin: ToolPlugin = {
  tool: {
    name: "slack_notify",
    description: "Send a notification to Slack webhook",
    parameters: {
      type: "object",
      properties: {
        webhookUrl: { type: "string", description: "Slack webhook URL" },
        message: { type: "string", description: "Message to send" },
        channel: { type: "string", description: "Channel override" }
      },
      required: ["webhookUrl", "message"]
    },
    handler: async (args: { webhookUrl: string; message: string; channel?: string }) => {
      // In real implementation, would POST to Slack webhook
      logger.info(`Slack notification: ${args.message}`);
      return { success: true, message: "Notification sent" };
    }
  }
};

// Example: Local-only LLM Provider Plugin (for testing)
export const localTestProviderPlugin: ProviderPlugin = {
  name: "local-test",
  matches: (model: string) => model === "local-test",
  createProvider: () => {
    return {
      async complete() {
        return {
          content: "Local test response",
          toolCalls: undefined,
          usage: { promptTokens: 0, completionTokens: 0, totalTokens: 0 },
          cost: 0
        };
      }
    };
  }
};

// Complete example plugin bundle
export const examplePluginBundle: Plugin = createPlugin(
  "repatch-examples",
  "1.0.0",
  {
    steps: [customLintStepPlugin],
    tools: [slackToolPlugin],
    providers: [localTestProviderPlugin],
    init: async () => {
      logger.info("Example plugin bundle initialized");
    }
  }
);