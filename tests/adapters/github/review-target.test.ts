import { describe, expect, it } from "vitest";

import { createReviewTargetFromPullRequestWebhook } from "../../../src/adapters/github/review-target.js";

describe("createReviewTargetFromPullRequestWebhook", () => {
  it("maps a GitHub pull_request webhook payload into a ReviewTarget", () => {
    const reviewTarget = createReviewTargetFromPullRequestWebhook({
      event: "pull_request",
      deliveryId: "delivery-1",
      payload: {
        action: "opened",
        number: 42,
        repository: {
          full_name: "acme/review-target",
        },
        pull_request: {
          base: { sha: "1111111111111111111111111111111111111111" },
          head: { sha: "2222222222222222222222222222222222222222" },
        },
        sender: {
          login: "octocat",
        },
      },
    });

    expect(reviewTarget).toEqual({
      platform: "github",
      repository: "acme/review-target",
      pull_request_number: 42,
      base_sha: "1111111111111111111111111111111111111111",
      head_sha: "2222222222222222222222222222222222222222",
      trigger: {
        kind: "pull_request",
        event: "pull_request",
        action: "opened",
        delivery_id: "delivery-1",
        command: null,
      },
      requested_by: "octocat",
    });
  });
});
