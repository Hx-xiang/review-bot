export interface ContextBudget {
  maxContextTokens: number;
  maxFilesRead: number;
}

export interface ContextBudgetItem {
  sourceRef: string;
  tokenEstimate: number;
}

export interface ContextBudgetInput {
  budget: ContextBudget;
  items: ContextBudgetItem[];
}

export interface ContextBudgetResult {
  passed: boolean;
  tokenBudgetUsed: number;
  filesRead: number;
  decisions: Array<
    | "token_budget_available"
    | "token_budget_exhausted"
    | "file_budget_available"
    | "file_budget_exhausted"
  >;
}

export function evaluateContextBudget(input: ContextBudgetInput): ContextBudgetResult {
  const tokenBudgetUsed = input.items.reduce((total, item) => total + item.tokenEstimate, 0);
  const filesRead = new Set(input.items.map((item) => item.sourceRef)).size;
  const tokenDecision =
    tokenBudgetUsed <= input.budget.maxContextTokens
      ? "token_budget_available"
      : "token_budget_exhausted";
  const fileDecision =
    filesRead <= input.budget.maxFilesRead ? "file_budget_available" : "file_budget_exhausted";

  return {
    passed: tokenDecision === "token_budget_available" && fileDecision === "file_budget_available",
    tokenBudgetUsed,
    filesRead,
    decisions: [tokenDecision, fileDecision],
  };
}
