import { describe, expect, it } from "vitest";

import { parseReadPullRequestArgs } from "../../../src/adapters/github/read-pr-args.js";

describe("parseReadPullRequestArgs", () => {
  it("parses repository and pull request number", () => {
    expect(parseReadPullRequestArgs(["acme/review-target", "42"])).toEqual({
      repository: "acme/review-target",
      pullRequestNumber: 42,
    });
  });

  it("rejects missing arguments", () => {
    expect(() => parseReadPullRequestArgs([])).toThrow(
      "usage: npm run github:read-pr -- <owner/repo> <pull_request_number>",
    );
  });

  it("rejects invalid pull request numbers", () => {
    expect(() => parseReadPullRequestArgs(["acme/review-target", "abc"])).toThrow(
      "pull_request_number must be a positive integer",
    );
  });
});
