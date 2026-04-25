export interface GitHubContentOctokit {
  request(route: string, params: Record<string, unknown>): Promise<{ data: unknown }>;
}

export interface GitHubRepositoryContentClientInput {
  octokit: GitHubContentOctokit;
  repository: string;
  ref: string;
}

export function createGitHubRepositoryContentClient(input: GitHubRepositoryContentClientInput) {
  return {
    async readFile(path: string): Promise<string> {
      const [owner, repo] = input.repository.split("/");
      const response = await input.octokit.request("GET /repos/{owner}/{repo}/contents/{path}", {
        owner,
        repo,
        path,
        ref: input.ref,
      });
      const data = response.data as { content: string; encoding: string };

      return data.encoding === "base64"
        ? Buffer.from(data.content, "base64").toString("utf8")
        : data.content;
    },
  };
}
