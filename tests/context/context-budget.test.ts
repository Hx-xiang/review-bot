import { describe, expect, it } from "vitest";

import { evaluateContextBudget } from "../../src/context/context-budget.js";

describe("evaluateContextBudget", () => {
  it("passes when token and file usage stay within budget", () => {
    const result = evaluateContextBudget({
      budget: {
        maxContextTokens: 100,
        maxFilesRead: 2,
      },
      items: [
        { sourceRef: "src/a.ts", tokenEstimate: 30 },
        { sourceRef: "src/b.ts", tokenEstimate: 40 },
      ],
    });

    expect(result).toEqual({
      passed: true,
      tokenBudgetUsed: 70,
      filesRead: 2,
      decisions: ["token_budget_available", "file_budget_available"],
    });
  });

  it("fails when estimated tokens exceed the managed budget", () => {
    const result = evaluateContextBudget({
      budget: {
        maxContextTokens: 60,
        maxFilesRead: 3,
      },
      items: [
        { sourceRef: "src/a.ts", tokenEstimate: 30 },
        { sourceRef: "src/b.ts", tokenEstimate: 40 },
      ],
    });

    expect(result).toEqual({
      passed: false,
      tokenBudgetUsed: 70,
      filesRead: 2,
      decisions: ["token_budget_exhausted", "file_budget_available"],
    });
  });

  it("counts unique source refs for file budget", () => {
    const result = evaluateContextBudget({
      budget: {
        maxContextTokens: 100,
        maxFilesRead: 1,
      },
      items: [
        { sourceRef: "src/a.ts", tokenEstimate: 20 },
        { sourceRef: "src/a.ts", tokenEstimate: 10 },
        { sourceRef: "src/b.ts", tokenEstimate: 20 },
      ],
    });

    expect(result).toEqual({
      passed: false,
      tokenBudgetUsed: 50,
      filesRead: 2,
      decisions: ["token_budget_available", "file_budget_exhausted"],
    });
  });
});
