import { readFile } from "node:fs/promises";

import { describe, expect, it } from "vitest";

import { runLocalReplay } from "../../src/harness/local-replay.js";

describe("runLocalReplay", () => {
  it("turns a PR fixture into a review execution report", async () => {
    const fixture: unknown = JSON.parse(
      await readFile("tests/fixtures/replay/simple-pr.json", "utf8"),
    );

    const result = runLocalReplay(fixture);

    expect(result.execution.review_target.repository).toBe("acme/review-target");
    expect(result.reviewPlan.mode).toBe("dry-run");
    expect(result.contextBundle.items).toHaveLength(2);
    expect(result.findings).toHaveLength(1);
    expect(result.reviewComments).toHaveLength(1);
    expect(result.executionReport.findings_total).toBe(1);
    expect(result.executionReport.comments_published).toBe(1);
    expect(result.executionReport.guardrail_decisions).toContain("finding_evidence_resolved");
    expect(result.executionReport.guardrail_decisions).toContain("token_budget_available");
    expect(result.executionReport.guardrail_decisions).toContain("file_budget_available");
    expect(result.executionReport.guardrail_decisions).toContain("retrieval_trace_complete");
    expect(result.traceEvents.map((event) => event.event_type)).toContain("finding_generated");
  });

  it("suppresses low confidence findings before creating comments", async () => {
    const fixture: unknown = JSON.parse(
      await readFile("tests/fixtures/replay/low-confidence-pr.json", "utf8"),
    );

    const result = runLocalReplay(fixture);

    expect(result.findings).toHaveLength(1);
    expect(result.findings[0]?.should_publish).toBe(false);
    expect(result.findings[0]?.suppression_reason).toBe("confidence_below_threshold");
    expect(result.reviewComments).toEqual([]);
    expect(result.executionReport.comments_published).toBe(0);
    expect(result.executionReport.comments_suppressed).toBe(1);
  });

  it("blocks comment creation when the output guardrail budget is exhausted", async () => {
    const fixture = JSON.parse(
      await readFile("tests/fixtures/replay/simple-pr.json", "utf8"),
    ) as Record<string, unknown>;
    fixture.published_comment_count = 5;

    const result = runLocalReplay(fixture);

    expect(result.findings[0]?.should_publish).toBe(false);
    expect(result.findings[0]?.suppression_reason).toBe("comment_budget_exhausted");
    expect(result.reviewComments).toEqual([]);
    expect(result.executionReport.comments_published).toBe(0);
    expect(result.executionReport.comments_suppressed).toBe(1);
    expect(result.executionReport.guardrail_decisions).toEqual([
      "evidence_present",
      "comment_budget_exhausted",
      "finding_evidence_resolved",
      "token_budget_available",
      "file_budget_available",
      "retrieval_trace_complete",
    ]);
  });
});
