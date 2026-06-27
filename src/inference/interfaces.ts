export interface LLMMessage {
  role: "system" | "user" | "assistant" | "tool";
  content: string;
  name?: string;
  toolCallId?: string;
  toolCalls?: ToolCall[];
}

export interface LLMResponse {
  content: string;
  raw?: string;
  toolCalls?: ToolCall[];
  usage?: {
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
  };
  cost?: number;
}

export interface ToolCall {
  id: string;
  name: string;
  arguments: Record<string, unknown>;
}

export interface ToolDefinition {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}

export interface ProviderConfig {
  model?: string;
  apiKey?: string;
  baseUrl?: string;
  temperature?: number;
  maxTokens?: number;
}

export interface LLMProvider {
  complete(messages: LLMMessage[], tools?: ToolDefinition[]): Promise<LLMResponse>;
  streamComplete?(messages: LLMMessage[], tools?: ToolDefinition[]): AsyncGenerator<LLMResponse>;
}

export interface ProviderFactory {
  create(config: ProviderConfig): LLMProvider;
  matches(model: string): boolean;
  name: string;
}