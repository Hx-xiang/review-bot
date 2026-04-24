import { describe, expect, it } from "vitest";

import { createGitHubReviewCommentPayloads } from "../../../src/adapters/github/review-comments.js";

describe("createGitHubReviewCommentPayloads", () => {
  it("returns no GitHub comments when publishing is disabled", () => {
    const payloads = createGitHubReviewCommentPayloads({
      allowPublish: false,
      comments: [
        {
          body: "请补充空 userId 场景测试。",
          filePath: "src/session.ts",
          line: 12,
          side: "RIGHT",
        },
      ],
    });

    expect(payloads).toEqual([]);
  });

  it("maps internal review comments to GitHub review comment payloads", () => {
    const payloads = createGitHubReviewCommentPayloads({
      allowPublish: true,
      comments: [
        {
          body: "请补充空 userId 场景测试。",
          filePath: "src/session.ts",
          line: 12,
          side: "RIGHT",
        },
      ],
    });

    expect(payloads).toEqual([
      {
        body: "请补充空 userId 场景测试。",
        path: "src/session.ts",
        line: 12,
        side: "RIGHT",
      },
    ]);
  });
});
