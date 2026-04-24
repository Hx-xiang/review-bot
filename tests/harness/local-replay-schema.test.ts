import { readFile } from "node:fs/promises";

import { describe, expect, it } from "vitest";

import { runLocalReplay } from "../../src/harness/local-replay.js";
import { validateJsonWithSchema } from "../../src/shared/json-schema.js";

describe("local replay schema compatibility", () => {
  it("emits objects that match the runtime schemas", async () => {
    const fixture: unknown = JSON.parse(
      await readFile("tests/fixtures/replay/simple-pr.json", "utf8"),
    );
    const result = runLocalReplay(fixture);

    await expect(
      validateJsonWithSchema("schemas/execution.schema.json", result.execution),
    ).resolves.toEqual([]);
    await expect(
      validateJsonWithSchema("schemas/review-plan.schema.json", result.reviewPlan),
    ).resolves.toEqual([]);
    await expect(
      validateJsonWithSchema("schemas/context-bundle.schema.json", result.contextBundle),
    ).resolves.toEqual([]);
    await expect(
      validateJsonWithSchema("schemas/finding.schema.json", result.findings[0]),
    ).resolves.toEqual([]);
    await expect(
      validateJsonWithSchema("schemas/review-comment.schema.json", result.reviewComments[0]),
    ).resolves.toEqual([]);
    await expect(
      validateJsonWithSchema("schemas/execution-report.schema.json", result.executionReport),
    ).resolves.toEqual([]);
    await expect(
      validateJsonWithSchema("schemas/trace-event.schema.json", result.traceEvents[0]),
    ).resolves.toEqual([]);
  });
});
