import { AgentState, Step } from "../state.js";
import { ToolCall, LLMResponse } from "../../inference/provider.js";

export interface StepResult {
  nextStep: Step;
  state: AgentState;
  cost?: number;
}

export interface StepDependencies {
  model: string;
  maxIterations: number;
  isLocal?: boolean;
  sandboxImageTag?: string;
  executeTool(toolCall: ToolCall, state: AgentState): Promise<unknown>;
  onLLMResponse?(response: LLMResponse): void;
}

export interface BaseStep {
  readonly name: Step;
  execute(state: AgentState): Promise<StepResult>;
}
