export interface OutputGuardrailInput {
  finding: {
    findingId: string;
    evidence: string[];
  };
  publishedCommentCount: number;
  maxComments: number;
}

export interface OutputGuardrailResult {
  passed: boolean;
  decisions: Array<
    | "evidence_present"
    | "missing_evidence"
    | "comment_budget_available"
    | "comment_budget_exhausted"
  >;
}

export function evaluateOutputGuardrail(input: OutputGuardrailInput): OutputGuardrailResult {
  const evidenceDecision =
    input.finding.evidence.length > 0 ? "evidence_present" : "missing_evidence";
  const budgetDecision =
    input.publishedCommentCount < input.maxComments
      ? "comment_budget_available"
      : "comment_budget_exhausted";

  return {
    passed:
      evidenceDecision === "evidence_present" && budgetDecision === "comment_budget_available",
    decisions: [evidenceDecision, budgetDecision],
  };
}
