import { describe, expect, it } from "vitest";

import { createOctokitPullRequestClient } from "../../../src/adapters/github/octokit-pull-request-client.js";

describe("createOctokitPullRequestClient", () => {
  it("loads PR metadata and files with an installation Octokit", async () => {
    const requests: Array<{ route: string; params: unknown }> = [];
    const client = createOctokitPullRequestClient({
      app: {
        getInstallationOctokit(installationId) {
          expect(installationId).toBe(1001);
          return Promise.resolve({
            request(route: string, params: unknown) {
              requests.push({ route, params });

              if (route === "GET /repos/{owner}/{repo}/pulls/{pull_number}") {
                return Promise.resolve({
                  data: {
                    title: "Handle missing user id",
                    body: "This PR adds a null return path.",
                    user: { login: "octocat" },
                  },
                });
              }

              return Promise.resolve({
                data: [
                  {
                    filename: "src/session.ts",
                    status: "modified",
                    patch: "@@ -1,2 +1,4 @@",
                  },
                ],
              });
            },
          });
        },
      },
      installationId: 1001,
    });

    await expect(
      client.getPullRequest({
        repository: "acme/review-target",
        pullRequestNumber: 42,
      }),
    ).resolves.toEqual({
      title: "Handle missing user id",
      body: "This PR adds a null return path.",
      authorLogin: "octocat",
    });

    await expect(
      client.listPullRequestFiles({
        repository: "acme/review-target",
        pullRequestNumber: 42,
      }),
    ).resolves.toEqual([
      {
        filename: "src/session.ts",
        status: "modified",
        patch: "@@ -1,2 +1,4 @@",
      },
    ]);

    expect(requests).toEqual([
      {
        route: "GET /repos/{owner}/{repo}/pulls/{pull_number}",
        params: {
          owner: "acme",
          repo: "review-target",
          pull_number: 42,
        },
      },
      {
        route: "GET /repos/{owner}/{repo}/pulls/{pull_number}/files",
        params: {
          owner: "acme",
          repo: "review-target",
          pull_number: 42,
        },
      },
    ]);
  });
});
