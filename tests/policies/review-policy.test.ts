import { describe, expect, it } from "vitest";

import { applyReviewPolicy } from "../../src/policies/review-policy.js";

const policy = {
  minConfidence: 0.8,
  requireEvidence: true,
  maxComments: 1,
};

describe("applyReviewPolicy", () => {
  it("publishes high confidence findings with evidence within comment budget", () => {
    const decisions = applyReviewPolicy({
      findings: [
        {
          findingId: "finding-1",
          confidence: 0.9,
          evidence: ["ctx-1"],
        },
      ],
      policy,
    });

    expect(decisions).toEqual([
      {
        findingId: "finding-1",
        shouldPublish: true,
        reason: "published",
      },
    ]);
  });

  it("suppresses low confidence findings", () => {
    const decisions = applyReviewPolicy({
      findings: [
        {
          findingId: "finding-1",
          confidence: 0.4,
          evidence: ["ctx-1"],
        },
      ],
      policy,
    });

    expect(decisions[0]).toEqual({
      findingId: "finding-1",
      shouldPublish: false,
      reason: "confidence_below_threshold",
    });
  });

  it("suppresses findings without evidence when evidence is required", () => {
    const decisions = applyReviewPolicy({
      findings: [
        {
          findingId: "finding-1",
          confidence: 0.9,
          evidence: [],
        },
      ],
      policy,
    });

    expect(decisions[0]).toEqual({
      findingId: "finding-1",
      shouldPublish: false,
      reason: "missing_evidence",
    });
  });

  it("suppresses findings after the comment budget is exhausted", () => {
    const decisions = applyReviewPolicy({
      findings: [
        {
          findingId: "finding-1",
          confidence: 0.9,
          evidence: ["ctx-1"],
        },
        {
          findingId: "finding-2",
          confidence: 0.95,
          evidence: ["ctx-2"],
        },
      ],
      policy,
    });

    expect(decisions[1]).toEqual({
      findingId: "finding-2",
      shouldPublish: false,
      reason: "comment_budget_exhausted",
    });
  });
});
