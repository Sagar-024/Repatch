import { AgentState, Step } from "../orchestrator/state.js";
import { ToolCall, LLMResponse } from "../inference/interfaces.js";

export type EventName =
  | "step:start"
  | "step:end"
  | "step:error"
  | "tool:call"
  | "tool:result"
  | "tool:error"
  | "llm:request"
  | "llm:response"
  | "llm:error"
  | "budget:warning"
  | "budget:exceeded"
  | "checkpoint:save"
  | "checkpoint:load"
  | "run:start"
  | "run:end"
  | "run:error";

export interface EventPayload {
  "step:start": { step: Step; state: AgentState };
  "step:end": { step: Step; state: AgentState; durationMs: number; cost?: number };
  "step:error": { step: Step; state: AgentState; error: Error; durationMs: number };
  "tool:call": { toolName: string; args: Record<string, unknown>; state: AgentState };
  "tool:result": { toolName: string; result: unknown; durationMs: number };
  "tool:error": { toolName: string; error: Error; durationMs: number };
  "llm:request": { model: string; messages: any[]; tools?: any[] };
  "llm:response": { model: string; response: LLMResponse; durationMs: number };
  "llm:error": { model: string; error: Error; durationMs: number };
  "budget:warning": { message: string; spent: number; limit: number };
  "budget:exceeded": { spent: number; limit: number };
  "checkpoint:save": { state: AgentState; path: string };
  "checkpoint:load": { state: AgentState; path: string };
  "run:start": { repoUrl: string; issueText: string; isLocal: boolean };
  "run:end": { state: AgentState; durationMs: number };
  "run:error": { error: Error; durationMs: number };
}

export type EventHandler<K extends EventName> = (payload: EventPayload[K]) => void | Promise<void>;

export class EventBus {
  private handlers: Map<EventName, Set<EventHandler<any>>> = new Map();

  on<K extends EventName>(event: K, handler: EventHandler<K>): () => void {
    if (!this.handlers.has(event)) {
      this.handlers.set(event, new Set());
    }
    this.handlers.get(event)!.add(handler);
    return () => this.off(event, handler);
  }

  off<K extends EventName>(event: K, handler: EventHandler<K>): boolean {
    const set = this.handlers.get(event);
    if (!set) return false;
    return set.delete(handler);
  }

  async emit<K extends EventName>(event: K, payload: EventPayload[K]): Promise<void> {
    const set = this.handlers.get(event);
    if (!set) return;
    await Promise.all(
      Array.from(set).map(async (handler) => {
        try {
          await handler(payload);
        } catch (err) {
          console.error(`Event handler error for ${event}:`, err);
        }
      })
    );
  }

  clear(): void {
    this.handlers.clear();
  }

  listenerCount(event: EventName): number {
    return this.handlers.get(event)?.size ?? 0;
  }
}

export const eventBus = new EventBus();