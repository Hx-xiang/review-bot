import { describe, expect, it } from "vitest";

import { createReviewCheckRunPayload } from "../../../src/adapters/github/check-run.js";

describe("createReviewCheckRunPayload", () => {
  it("creates a neutral completed check run payload from an execution report", () => {
    const payload = createReviewCheckRunPayload({
      headSha: "2222222222222222222222222222222222222222",
      report: {
        summary: "本地 replay 生成 1 条候选问题，并发布 1 条 dry-run 评论草稿。",
        findingsTotal: 1,
        commentsPublished: 1,
        commentsSuppressed: 0,
      },
    });

    expect(payload).toEqual({
      name: "Review Bot",
      head_sha: "2222222222222222222222222222222222222222",
      status: "completed",
      conclusion: "neutral",
      output: {
        title: "Review Bot Report",
        summary:
          "本地 replay 生成 1 条候选问题，并发布 1 条 dry-run 评论草稿。\n\nFindings: 1\nComments: 1 published, 0 suppressed",
      },
    });
  });
});
