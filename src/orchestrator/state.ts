// State type definitions

export type Step =
  | "UNDERSTAND"
  | "EXPLORE"
  | "REPRODUCE"
  | "PLAN"
  | "EXECUTE"
  | "VERIFY"
  | "SUBMIT"
  | "CUSTOM_LINT";

export interface AgentState {
  currentStep: Step;
  repoUrl: string;
  issueUrl: string;
  issueText: string;
  repoPath: string;
  fileTree?: string;
  monologue?: string;
  visitedFiles: string[];
  reproductionTest?: string;
  reproductionFailureOutput?: string;
  verificationSuccessOutput?: string;
  lintOutput?: string;
  hint?: string;
  references?: string[];
  fixPatch?: string;
  errorLogs: string[];
  history: HistoryEntry[];
  totalCost: number;
}

export interface HistoryEntry {
  step: Step;
  action: string;
  result: string;
  timestamp: number;
}

export function createInitialState(
  repoUrl: string,
  issueUrl: string,
  issueText: string,
  repoPath: string,
  hint?: string
): AgentState {
  return {
    currentStep: "UNDERSTAND",
    repoUrl,
    issueUrl,
    issueText,
    repoPath,
    visitedFiles: [],
    hint,
    errorLogs: [],
    history: [],
    totalCost: 0
  };
}