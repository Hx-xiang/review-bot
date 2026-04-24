import { describe, expect, it } from "vitest";

import { projectName, validateSchemaFiles } from "../../src/shared/index.js";

describe("shared exports", () => {
  it("exposes shared utilities from one entrypoint", () => {
    expect(projectName).toBe("review-bot");
    expect(validateSchemaFiles).toBeTypeOf("function");
  });
});
