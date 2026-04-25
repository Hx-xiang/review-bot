import { describe, expect, it } from "vitest";

import { getRepositoryInstallationId } from "../../../src/adapters/github/installation.js";

describe("getRepositoryInstallationId", () => {
  it("loads the GitHub App installation id for a repository", async () => {
    const requests: Array<{ route: string; params: unknown }> = [];

    const installationId = await getRepositoryInstallationId({
      app: {
        octokit: {
          request(route: string, params: unknown) {
            requests.push({ route, params });

            return Promise.resolve({
              data: {
                id: 1001,
              },
            });
          },
        },
      },
      repository: "acme/review-target",
    });

    expect(installationId).toBe(1001);
    expect(requests).toEqual([
      {
        route: "GET /repos/{owner}/{repo}/installation",
        params: {
          owner: "acme",
          repo: "review-target",
        },
      },
    ]);
  });
});
