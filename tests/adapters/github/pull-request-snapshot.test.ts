import { describe, expect, it } from "vitest";

import { loadGitHubPullRequestSnapshot } from "../../../src/adapters/github/pull-request-snapshot.js";

describe("loadGitHubPullRequestSnapshot", () => {
  it("loads PR metadata and changed file patches through the GitHub client port", async () => {
    const snapshot = await loadGitHubPullRequestSnapshot({
      client: {
        getPullRequest() {
          return Promise.resolve({
            title: "Handle missing user id",
            body: "This PR adds a null return path.",
            authorLogin: "octocat",
          });
        },
        listPullRequestFiles() {
          return Promise.resolve([
            {
              filename: "src/session.ts",
              status: "modified",
              patch: "@@ -1,2 +1,4 @@",
            },
            {
              filename: "src/session.test.ts",
              status: "added",
              patch: "@@ -0,0 +1,3 @@",
            },
          ]);
        },
      },
      repository: "acme/review-target",
      pullRequestNumber: 42,
    });

    expect(snapshot).toEqual({
      repository: "acme/review-target",
      pullRequestNumber: 42,
      title: "Handle missing user id",
      body: "This PR adds a null return path.",
      authorLogin: "octocat",
      diffFiles: [
        {
          path: "src/session.ts",
          status: "modified",
          patch: "@@ -1,2 +1,4 @@",
        },
        {
          path: "src/session.test.ts",
          status: "added",
          patch: "@@ -0,0 +1,3 @@",
        },
      ],
    });
  });
});
