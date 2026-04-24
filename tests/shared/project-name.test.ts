import { describe, expect, it } from "vitest";

import { projectName } from "../../src/shared/index.js";

describe("projectName", () => {
  it("exposes the package project name", () => {
    expect(projectName).toBe("review-bot");
  });
});
