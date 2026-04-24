import { describe, expect, it } from "vitest";

import { validateRetrievalTraceCoverage } from "../../src/context/retrieval-trace.js";

describe("validateRetrievalTraceCoverage", () => {
  it("passes when every context item has a matching retrieval trace", () => {
    const result = validateRetrievalTraceCoverage({
      contextItems: [{ contextId: "ctx-1" }, { contextId: "ctx-2" }],
      retrievalTrace: [{ contextId: "ctx-1" }, { contextId: "ctx-2" }],
    });

    expect(result).toEqual({
      passed: true,
      missingTraceContextIds: [],
      orphanTraceContextIds: [],
      decisions: ["retrieval_trace_complete"],
    });
  });

  it("fails when a context item is missing its retrieval trace", () => {
    const result = validateRetrievalTraceCoverage({
      contextItems: [{ contextId: "ctx-1" }, { contextId: "ctx-2" }],
      retrievalTrace: [{ contextId: "ctx-1" }],
    });

    expect(result).toEqual({
      passed: false,
      missingTraceContextIds: ["ctx-2"],
      orphanTraceContextIds: [],
      decisions: ["retrieval_trace_missing"],
    });
  });

  it("fails when retrieval trace references context that was not included", () => {
    const result = validateRetrievalTraceCoverage({
      contextItems: [{ contextId: "ctx-1" }],
      retrievalTrace: [{ contextId: "ctx-1" }, { contextId: "ctx-ghost" }],
    });

    expect(result).toEqual({
      passed: false,
      missingTraceContextIds: [],
      orphanTraceContextIds: ["ctx-ghost"],
      decisions: ["retrieval_trace_orphaned"],
    });
  });
});
