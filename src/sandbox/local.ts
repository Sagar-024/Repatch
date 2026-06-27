import { execa } from "execa";
import * as fs from "fs";
import * as path from "path";
import { NixpacksPlan, getBuildPlan } from "./nixpacks.js";
import { logger } from "../utils/logger.js";

export interface LocalExecResult {
  stdout: string;
  stderr: string;
  exitCode: number;
}

export interface LocalExecutionContext {
  repoPath: string;
  plan: NixpacksPlan;
  env?: Record<string, string>;
}

export async function ensureDependenciesInstalled(context: LocalExecutionContext): Promise<void> {
  const { repoPath, plan } = context;
  
  if (plan.installCmd.length === 0) return;
  
  logger.debug(`Installing dependencies for ${plan.language}...`);
  
  for (const cmd of plan.installCmd) {
    try {
      const { stdout, stderr, exitCode } = await execa("sh", ["-c", cmd], {
        cwd: repoPath,
        reject: false,
        env: { ...process.env, ...context.env }
      });
      
      if (exitCode !== 0) {
        logger.warn(`Dependency install failed (${cmd}): ${stderr}`);
      } else {
        logger.debug(`Dependency install succeeded: ${cmd}`);
      }
    } catch (error) {
      logger.warn(`Dependency install error (${cmd}): ${error}`);
    }
  }
}

export async function runLocalCommand(context: LocalExecutionContext, cmd: string): Promise<LocalExecResult> {
  try {
    const { stdout, stderr, exitCode } = await execa("sh", ["-c", cmd], {
      cwd: context.repoPath,
      reject: false,
      env: { ...process.env, ...context.env }
    });
    
    return {
      stdout: stdout || "",
      stderr: stderr || "",
      exitCode: exitCode ?? 0
    };
  } catch (error) {
    return {
      stdout: "",
      stderr: String(error),
      exitCode: 1
    };
  }
}

export async function runLocalCommands(context: LocalExecutionContext, cmds: string[]): Promise<LocalExecResult> {
  if (cmds.length === 0) {
    return { stdout: "", stderr: "", exitCode: 0 };
  }
  
  let lastResult: LocalExecResult = { stdout: "", stderr: "", exitCode: 0 };
  
  for (const cmd of cmds) {
    logger.debug(`Running local command: ${cmd}`);
    lastResult = await runLocalCommand(context, cmd);
    
    if (lastResult.exitCode !== 0) {
      break;
    }
  }
  
  return lastResult;
}

export async function createLocalExecutionContext(repoPath: string): Promise<LocalExecutionContext> {
  const plan = await getBuildPlan(repoPath);
  logger.debug(`Local execution plan: ${plan.language} (${plan.builder})`);
  
  return {
    repoPath,
    plan,
    env: {
      CI: "true",
      NODE_ENV: "test"
    }
  };
}

export async function setupLocalEnvironment(repoPath: string): Promise<LocalExecutionContext> {
  const context = await createLocalExecutionContext(repoPath);
  await ensureDependenciesInstalled(context);
  return context;
}

export function getLocalTestCommand(context: LocalExecutionContext): string | null {
  const { repoPath, plan } = context;
  
  const packageJsonPath = path.join(repoPath, "package.json");
  if (fs.existsSync(packageJsonPath)) {
    try {
      const pkg = JSON.parse(fs.readFileSync(packageJsonPath, "utf-8"));
      if (pkg.scripts?.test) return "npm test";
      if (pkg.scripts?.check) return "npm run check";
    } catch { /* ignore */ }
  }
  
  if (plan.startCmd.length > 0) {
    return plan.startCmd.join(" && ");
  }
  
  return null;
}

export function getLocalLintCommand(context: LocalExecutionContext): string | null {
  const { repoPath, plan } = context;
  
  const packageJsonPath = path.join(repoPath, "package.json");
  if (fs.existsSync(packageJsonPath)) {
    try {
      const pkg = JSON.parse(fs.readFileSync(packageJsonPath, "utf-8"));
      if (pkg.scripts?.lint) return "npm run lint";
      if (pkg.scripts?.format) return "npm run format";
      if (pkg.scripts?.check) return "npm run check";
    } catch { /* ignore */ }
  }
  
  const configFiles: Record<string, string> = {
    ".eslintrc": "npx eslint .",
    ".eslintrc.js": "npx eslint .",
    ".eslintrc.json": "npx eslint .",
    ".prettierrc": "npx prettier --check .",
    "ruff.toml": "ruff check .",
    ".ruff.toml": "ruff check .",
    "pyproject.toml": "ruff check .",
  };
  
  for (const [file, cmd] of Object.entries(configFiles)) {
    if (fs.existsSync(path.join(repoPath, file))) {
      return cmd;
    }
  }
  
  return null;
}

export function getLocalFormatCommand(context: LocalExecutionContext): string | null {
  const { repoPath } = context;
  
  const packageJsonPath = path.join(repoPath, "package.json");
  if (fs.existsSync(packageJsonPath)) {
    try {
      const pkg = JSON.parse(fs.readFileSync(packageJsonPath, "utf-8"));
      if (pkg.scripts?.format) return "npm run format";
      if (pkg.scripts?.fix) return "npm run fix";
    } catch { /* ignore */ }
  }
  
  const formatFiles: Record<string, string> = {
    ".prettierrc": "npx prettier --write .",
    "pyproject.toml": "black .",
    "ruff.toml": "ruff format .",
    ".rustfmt.toml": "cargo fmt",
    "go.mod": "go fmt ./...",
  };
  
  for (const [file, cmd] of Object.entries(formatFiles)) {
    if (fs.existsSync(path.join(repoPath, file))) {
      return cmd;
    }
  }
  
  return null;
}