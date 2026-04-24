export interface EvidenceContextItem {
  contextId: string;
}

export interface EvidenceFinding {
  findingId: string;
  evidence: string[];
}

export interface MissingEvidenceReference {
  findingId: string;
  contextId: string | null;
}

export interface FindingEvidenceInput {
  contextItems: EvidenceContextItem[];
  findings: EvidenceFinding[];
}

export interface FindingEvidenceResult {
  passed: boolean;
  missingEvidence: MissingEvidenceReference[];
  decisions: Array<"finding_evidence_resolved" | "finding_evidence_missing">;
}

export function validateFindingEvidence(input: FindingEvidenceInput): FindingEvidenceResult {
  const contextIds = new Set(input.contextItems.map((item) => item.contextId));
  const missingEvidence = input.findings.flatMap<MissingEvidenceReference>((finding) => {
    if (finding.evidence.length === 0) {
      return [{ findingId: finding.findingId, contextId: null }];
    }

    return finding.evidence
      .filter((contextId) => !contextIds.has(contextId))
      .map((contextId) => ({ findingId: finding.findingId, contextId }));
  });

  return {
    passed: missingEvidence.length === 0,
    missingEvidence,
    decisions:
      missingEvidence.length === 0 ? ["finding_evidence_resolved"] : ["finding_evidence_missing"],
  };
}
