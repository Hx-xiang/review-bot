export interface ReviewPolicyInput {
  findings: PolicyFinding[];
  policy: {
    minConfidence: number;
    requireEvidence: boolean;
    maxComments: number;
  };
}

export interface PolicyFinding {
  findingId: string;
  confidence: number;
  evidence: string[];
}

export interface PolicyDecision {
  findingId: string;
  shouldPublish: boolean;
  reason:
    | "published"
    | "confidence_below_threshold"
    | "missing_evidence"
    | "comment_budget_exhausted";
}

export function applyReviewPolicy(input: ReviewPolicyInput): PolicyDecision[] {
  let publishedCount = 0;

  return input.findings.map((finding) => {
    if (finding.confidence < input.policy.minConfidence) {
      return suppress(finding.findingId, "confidence_below_threshold");
    }

    if (input.policy.requireEvidence && finding.evidence.length === 0) {
      return suppress(finding.findingId, "missing_evidence");
    }

    if (publishedCount >= input.policy.maxComments) {
      return suppress(finding.findingId, "comment_budget_exhausted");
    }

    publishedCount += 1;

    return {
      findingId: finding.findingId,
      shouldPublish: true,
      reason: "published",
    };
  });
}

function suppress(
  findingId: string,
  reason: Exclude<PolicyDecision["reason"], "published">,
): PolicyDecision {
  return {
    findingId,
    shouldPublish: false,
    reason,
  };
}
