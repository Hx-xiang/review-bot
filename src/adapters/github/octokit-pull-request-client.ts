import type { GitHubPullRequestClient } from "./pull-request-snapshot.js";

export interface InstallationOctokit {
  request(route: string, params: Record<string, unknown>): Promise<{ data: unknown }>;
}

export interface GitHubAppWithInstallations {
  getInstallationOctokit(installationId: number): Promise<InstallationOctokit>;
}

export interface CreateOctokitPullRequestClientInput {
  app: GitHubAppWithInstallations;
  installationId: number;
}

export function createOctokitPullRequestClient(
  input: CreateOctokitPullRequestClientInput,
): GitHubPullRequestClient {
  return {
    async getPullRequest({ repository, pullRequestNumber }) {
      const octokit = await input.app.getInstallationOctokit(input.installationId);
      const { owner, repo } = parseRepository(repository);
      const response = await octokit.request("GET /repos/{owner}/{repo}/pulls/{pull_number}", {
        owner,
        repo,
        pull_number: pullRequestNumber,
      });
      const data = response.data as {
        title: string;
        body: string | null;
        user: { login: string } | null;
      };

      return {
        title: data.title,
        body: data.body,
        authorLogin: data.user?.login ?? null,
      };
    },
    async listPullRequestFiles({ repository, pullRequestNumber }) {
      const octokit = await input.app.getInstallationOctokit(input.installationId);
      const { owner, repo } = parseRepository(repository);
      const response = await octokit.request(
        "GET /repos/{owner}/{repo}/pulls/{pull_number}/files",
        {
          owner,
          repo,
          pull_number: pullRequestNumber,
        },
      );
      const files = response.data as Array<{
        filename: string;
        status: string;
        patch?: string;
      }>;

      return files.map((file) => ({
        filename: file.filename,
        status: file.status,
        patch: file.patch ?? "",
      }));
    },
  };
}

function parseRepository(repository: string): { owner: string; repo: string } {
  const [owner, repo] = repository.split("/");

  if (!owner || !repo) {
    throw new Error(`Invalid GitHub repository: ${repository}`);
  }

  return { owner, repo };
}
