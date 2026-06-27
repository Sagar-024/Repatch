import { Tool } from "../tools/registry.js";
import { logger } from "./logger.js";

export interface ToolCall {
  id: string;
  name: string;
  arguments: Record<string, unknown>;
}

export function validateToolCall(toolCall: ToolCall, tool: Tool): { valid: boolean; error?: string } {
  if (!tool.parameters) {
    return { valid: false, error: `Tool "${tool.name}" has no parameter schema` };
  }

  // Basic type check - if it's an object schema
  if (tool.parameters.type === "object" && tool.parameters.properties) {
    const required = (tool.parameters.required as string[]) || [];
    const properties = tool.parameters.properties as Record<string, unknown>;

    // Check required fields
    for (const field of required) {
      if (!(field in toolCall.arguments)) {
        return { 
          valid: false, 
          error: `Missing required field: "${field}" for tool "${tool.name}"` 
        };
      }
    }

    // Check unknown fields (optional - warn but don't fail)
    for (const key of Object.keys(toolCall.arguments)) {
      if (!(key in properties)) {
        logger.warn(`Tool "${tool.name}": unknown field "${key}" in arguments`);
      }
    }
  }

  return { valid: true };
}

export async function executeWithTimeout<T>(
  promise: Promise<T>, 
  timeoutMs: number,
  toolName: string
): Promise<T> {
  return Promise.race([
    promise,
    new Promise<never>((_, reject) => 
      setTimeout(() => reject(new Error(`Tool "${toolName}" timed out after ${timeoutMs}ms`)), timeoutMs)
    )
  ]);
}