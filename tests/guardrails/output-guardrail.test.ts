import { describe, expect, it } from "vitest";

import { evaluateOutputGuardrail } from "../../src/guardrails/output-guardrail.js";

describe("evaluateOutputGuardrail", () => {
  it("passes when a finding has evidence and comment budget remains", () => {
    const result = evaluateOutputGuardrail({
      finding: {
        findingId: "finding-1",
        evidence: ["ctx-1"],
      },
      publishedCommentCount: 0,
      maxComments: 1,
    });

    expect(result).toEqual({
      passed: true,
      decisions: ["evidence_present", "comment_budget_available"],
    });
  });

  it("fails without evidence", () => {
    const result = evaluateOutputGuardrail({
      finding: {
        findingId: "finding-1",
        evidence: [],
      },
      publishedCommentCount: 0,
      maxComments: 1,
    });

    expect(result).toEqual({
      passed: false,
      decisions: ["missing_evidence", "comment_budget_available"],
    });
  });

  it("fails when comment budget is exhausted", () => {
    const result = evaluateOutputGuardrail({
      finding: {
        findingId: "finding-1",
        evidence: ["ctx-1"],
      },
      publishedCommentCount: 1,
      maxComments: 1,
    });

    expect(result).toEqual({
      passed: false,
      decisions: ["evidence_present", "comment_budget_exhausted"],
    });
  });
});
