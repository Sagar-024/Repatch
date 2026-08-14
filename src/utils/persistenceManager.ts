import * as fs from "fs";
import * as path from "path";
import { AgentState } from "../orchestrator/state.js";
import { maskObject } from "./masking.js";
import { eventBus } from "./eventBus.js";

export class PersistenceManager {
  private checkpointDir: string;
  private checkpointFile: string;

  constructor(repoPath: string) {
    this.checkpointDir = path.join(repoPath, ".repatch");
    this.checkpointFile = path.join(this.checkpointDir, "state.json");
  }

  async save(state: AgentState): Promise<void> {
    try {
      if (!fs.existsSync(this.checkpointDir)) {
        fs.mkdirSync(this.checkpointDir, { recursive: true });
      }

      const safeState = maskObject(state);
      fs.writeFileSync(
        this.checkpointFile,
        JSON.stringify(safeState, null, 2),
        "utf-8"
      );

      await eventBus.emit("checkpoint:save", { 
        state, 
        path: this.checkpointFile 
      });
    } catch (error) {
      console.warn(`Persistence Warning: Could not save state: ${error}`);
    }
  }

  load(): AgentState | null {
    if (fs.existsSync(this.checkpointFile)) {
      try {
        const data = fs.readFileSync(this.checkpointFile, "utf-8");
        const state = JSON.parse(data) as AgentState;
        
        eventBus.emit("checkpoint:load", { 
          state, 
          path: this.checkpointFile 
        });
        
        return state;
      } catch {
        return null;
      }
    }
    return null;
  }

  getCheckpointPath(): string {
    return this.checkpointFile;
  }

  clear(): void {
    if (fs.existsSync(this.checkpointFile)) {
      fs.unlinkSync(this.checkpointFile);
    }
  }
}