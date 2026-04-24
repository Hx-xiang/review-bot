export interface TraceCoveredContextItem {
  contextId: string;
}

export interface RetrievalTraceEntry {
  contextId: string;
}

export interface RetrievalTraceCoverageInput {
  contextItems: TraceCoveredContextItem[];
  retrievalTrace: RetrievalTraceEntry[];
}

export interface RetrievalTraceCoverageResult {
  passed: boolean;
  missingTraceContextIds: string[];
  orphanTraceContextIds: string[];
  decisions: Array<
    "retrieval_trace_complete" | "retrieval_trace_missing" | "retrieval_trace_orphaned"
  >;
}

export function validateRetrievalTraceCoverage(
  input: RetrievalTraceCoverageInput,
): RetrievalTraceCoverageResult {
  const itemContextIds = new Set(input.contextItems.map((item) => item.contextId));
  const traceContextIds = new Set(input.retrievalTrace.map((trace) => trace.contextId));
  const missingTraceContextIds = [...itemContextIds].filter(
    (contextId) => !traceContextIds.has(contextId),
  );
  const orphanTraceContextIds = [...traceContextIds].filter(
    (contextId) => !itemContextIds.has(contextId),
  );
  const decisions: RetrievalTraceCoverageResult["decisions"] = [];

  if (missingTraceContextIds.length > 0) {
    decisions.push("retrieval_trace_missing");
  }

  if (orphanTraceContextIds.length > 0) {
    decisions.push("retrieval_trace_orphaned");
  }

  if (decisions.length === 0) {
    decisions.push("retrieval_trace_complete");
  }

  return {
    passed: decisions.length === 1 && decisions[0] === "retrieval_trace_complete",
    missingTraceContextIds,
    orphanTraceContextIds,
    decisions,
  };
}
