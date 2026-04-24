import { describe, expect, it } from "vitest";

import { validateFindingEvidence } from "../../src/context/finding-evidence.js";

describe("validateFindingEvidence", () => {
  it("passes when every finding evidence id exists in the context bundle", () => {
    const result = validateFindingEvidence({
      contextItems: [{ contextId: "ctx-1" }, { contextId: "ctx-2" }],
      findings: [
        { findingId: "finding-1", evidence: ["ctx-1"] },
        { findingId: "finding-2", evidence: ["ctx-2"] },
      ],
    });

    expect(result).toEqual({
      passed: true,
      missingEvidence: [],
      decisions: ["finding_evidence_resolved"],
    });
  });

  it("fails when a finding references context that is not in the bundle", () => {
    const result = validateFindingEvidence({
      contextItems: [{ contextId: "ctx-1" }],
      findings: [{ findingId: "finding-1", evidence: ["ctx-missing"] }],
    });

    expect(result).toEqual({
      passed: false,
      missingEvidence: [{ findingId: "finding-1", contextId: "ctx-missing" }],
      decisions: ["finding_evidence_missing"],
    });
  });

  it("fails when a finding has no evidence", () => {
    const result = validateFindingEvidence({
      contextItems: [{ contextId: "ctx-1" }],
      findings: [{ findingId: "finding-1", evidence: [] }],
    });

    expect(result).toEqual({
      passed: false,
      missingEvidence: [{ findingId: "finding-1", contextId: null }],
      decisions: ["finding_evidence_missing"],
    });
  });
});
