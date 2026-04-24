import { createHmac } from "node:crypto";

import { describe, expect, it } from "vitest";

import { verifyGitHubWebhookSignature } from "../../../src/adapters/github/webhook-signature.js";

describe("verifyGitHubWebhookSignature", () => {
  it("accepts a valid x-hub-signature-256 header", () => {
    const body = '{"action":"opened"}';
    const secret = "webhook-secret";
    const signature = createHmac("sha256", secret).update(body).digest("hex");

    expect(
      verifyGitHubWebhookSignature({
        body,
        secret,
        signatureHeader: `sha256=${signature}`,
      }),
    ).toBe(true);
  });

  it("rejects an invalid signature", () => {
    expect(
      verifyGitHubWebhookSignature({
        body: '{"action":"opened"}',
        secret: "webhook-secret",
        signatureHeader: "sha256=invalid",
      }),
    ).toBe(false);
  });

  it("rejects a missing or malformed signature header", () => {
    expect(
      verifyGitHubWebhookSignature({
        body: "{}",
        secret: "webhook-secret",
        signatureHeader: null,
      }),
    ).toBe(false);

    expect(
      verifyGitHubWebhookSignature({
        body: "{}",
        secret: "webhook-secret",
        signatureHeader: "sha1=legacy",
      }),
    ).toBe(false);
  });
});
