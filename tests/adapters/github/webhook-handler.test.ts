import { createHmac } from "node:crypto";

import { describe, expect, it } from "vitest";

import { handleGitHubWebhook } from "../../../src/adapters/github/webhook-handler.js";

describe("handleGitHubWebhook", () => {
  it("accepts a signed pull_request webhook and returns a ReviewTarget", () => {
    const secret = "webhook-secret";
    const body = JSON.stringify({
      action: "synchronize",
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
    });
    const signature = createHmac("sha256", secret).update(body).digest("hex");

    const result = handleGitHubWebhook({
      event: "pull_request",
      deliveryId: "delivery-1",
      body,
      signatureHeader: `sha256=${signature}`,
      secret,
    });

    expect(result).toEqual({
      accepted: true,
      reason: "accepted",
      reviewTarget: {
        platform: "github",
        repository: "acme/review-target",
        pull_request_number: 42,
        base_sha: "1111111111111111111111111111111111111111",
        head_sha: "2222222222222222222222222222222222222222",
        trigger: {
          kind: "pull_request",
          event: "pull_request",
          action: "synchronize",
          delivery_id: "delivery-1",
          command: null,
        },
        requested_by: "octocat",
      },
    });
  });

  it("rejects webhook payloads with invalid signatures", () => {
    const result = handleGitHubWebhook({
      event: "pull_request",
      deliveryId: "delivery-1",
      body: "{}",
      signatureHeader: "sha256=invalid",
      secret: "webhook-secret",
    });

    expect(result).toEqual({
      accepted: false,
      reason: "invalid_signature",
      reviewTarget: null,
    });
  });
});
