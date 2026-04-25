import { describe, expect, it } from "vitest";

import { createGitHubAppClient } from "../../../src/adapters/github/app-client.js";

describe("createGitHubAppClient", () => {
  it("creates an Octokit App from config and private key file content", async () => {
    const createdOptions: unknown[] = [];

    class FakeApp {
      constructor(options: unknown) {
        createdOptions.push(options);
      }

      getInstallationOctokit() {
        return Promise.resolve({});
      }
    }

    const app = await createGitHubAppClient({
      config: {
        appId: 12345,
        webhookSecret: "webhook-secret",
        privateKeyPath: "/tmp/review-bot.private-key.pem",
      },
      AppClass: FakeApp,
      readPrivateKey: (path) => {
        expect(path).toBe("/tmp/review-bot.private-key.pem");
        return Promise.resolve("-----BEGIN PRIVATE KEY-----\nmock\n-----END PRIVATE KEY-----");
      },
    });

    expect(app).toBeInstanceOf(FakeApp);
    expect(createdOptions).toEqual([
      {
        appId: 12345,
        privateKey: "-----BEGIN PRIVATE KEY-----\nmock\n-----END PRIVATE KEY-----",
        webhooks: {
          secret: "webhook-secret",
        },
      },
    ]);
  });
});
