import { BaseStep, StepDependencies } from "../orchestrator/steps/base.js";
import { Step } from "../orchestrator/state.js";
import { Tool } from "../tools/registry.js";
import { LLMProvider } from "../inference/interfaces.js";
import { logger } from "../utils/logger.js";

export interface StepPlugin {
  name: Step;
  createStep: (deps: StepDependencies) => BaseStep;
}

export interface ToolPlugin {
  tool: Tool;
}

export interface ProviderPlugin {
  name: string;
  createProvider: (config: any) => LLMProvider;
  matches: (model: string) => boolean;
}

export interface Plugin {
  name: string;
  version: string;
  steps?: StepPlugin[];
  tools?: ToolPlugin[];
  providers?: ProviderPlugin[];
  init?: () => Promise<void> | void;
}

export class PluginRegistry {
  private steps: Map<Step, StepPlugin> = new Map();
  private tools: Map<string, ToolPlugin> = new Map();
  private providers: ProviderPlugin[] = [];
  private loadedPlugins: Map<string, Plugin> = new Map();

  register(plugin: Plugin): void {
    if (this.loadedPlugins.has(plugin.name)) {
      logger.warn(`Plugin "${plugin.name}" already loaded, skipping`);
      return;
    }

    if (plugin.steps) {
      for (const step of plugin.steps) {
        if (this.steps.has(step.name)) {
          logger.warn(`Step "${step.name}" already registered, overriding`);
        }
        this.steps.set(step.name, step);
      }
    }

    if (plugin.tools) {
      for (const tool of plugin.tools) {
        if (this.tools.has(tool.tool.name)) {
          logger.warn(`Tool "${tool.tool.name}" already registered, overriding`);
        }
        this.tools.set(tool.tool.name, tool);
      }
    }

    if (plugin.providers) {
      for (const provider of plugin.providers) {
        this.providers.push(provider);
      }
    }

    this.loadedPlugins.set(plugin.name, plugin);
    logger.info(`Loaded plugin: ${plugin.name}@${plugin.version}`);
  }

  async initializeAll(): Promise<void> {
    for (const plugin of this.loadedPlugins.values()) {
      if (plugin.init) {
        await plugin.init();
      }
    }
  }

  getStep(name: Step): StepPlugin | undefined {
    return this.steps.get(name);
  }

  getTool(name: string): Tool | undefined {
    return this.tools.get(name)?.tool;
  }

  getAllSteps(): StepPlugin[] {
    return Array.from(this.steps.values());
  }

  getAllTools(): Tool[] {
    return Array.from(this.tools.values()).map(t => t.tool);
  }

  getProviders(): ProviderPlugin[] {
    return this.providers;
  }

  findProvider(model: string): ProviderPlugin | undefined {
    return this.providers.find(p => p.matches(model));
  }

  hasPlugin(name: string): boolean {
    return this.loadedPlugins.has(name);
  }

  unload(name: string): boolean {
    const plugin = this.loadedPlugins.get(name);
    if (!plugin) return false;

    if (plugin.steps) {
      for (const step of plugin.steps) {
        this.steps.delete(step.name);
      }
    }
    if (plugin.tools) {
      for (const tool of plugin.tools) {
        this.tools.delete(tool.tool.name);
      }
    }
    if (plugin.providers) {
      this.providers = this.providers.filter(p => !plugin.providers!.includes(p));
    }

    this.loadedPlugins.delete(name);
    logger.info(`Unloaded plugin: ${name}`);
    return true;
  }

  listPlugins(): { name: string; version: string }[] {
    return Array.from(this.loadedPlugins.values()).map(p => ({ name: p.name, version: p.version }));
  }
}

export const pluginRegistry = new PluginRegistry();

export function createPlugin(
  name: string,
  version: string,
  options: {
    steps?: StepPlugin[];
    tools?: ToolPlugin[];
    providers?: ProviderPlugin[];
    init?: () => Promise<void> | void;
  }
): Plugin {
  return { name, version, ...options };
}