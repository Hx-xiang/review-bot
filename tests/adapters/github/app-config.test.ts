import { describe, expect, it } from "vitest";

import { loadGitHubAppConfig } from "../../../src/adapters/github/app-config.js";

describe("loadGitHubAppConfig", () => {
  it("loads GitHub App config from environment values", () => {
    const config = loadGitHubAppConfig({
      GITHUB_APP_ID: "12345",
      GITHUB_WEBHOOK_SECRET: "webhook-secret",
      GITHUB_PRIVATE_KEY_PATH: "/tmp/review-bot.private-key.pem",
    });

    expect(config).toEqual({
      appId: 12345,
      webhookSecret: "webhook-secret",
      privateKeyPath: "/tmp/review-bot.private-key.pem",
    });
  });

  it("reports missing required environment values without exposing secrets", () => {
    expect(() => loadGitHubAppConfig({})).toThrow(
      "Missing GitHub App config: GITHUB_APP_ID, GITHUB_WEBHOOK_SECRET, GITHUB_PRIVATE_KEY_PATH",
    );
  });

  it("rejects non-numeric GitHub App IDs", () => {
    expect(() =>
      loadGitHubAppConfig({
        GITHUB_APP_ID: "abc",
        GITHUB_WEBHOOK_SECRET: "webhook-secret",
        GITHUB_PRIVATE_KEY_PATH: "/tmp/review-bot.private-key.pem",
      }),
    ).toThrow("GITHUB_APP_ID must be a number");
  });
});
