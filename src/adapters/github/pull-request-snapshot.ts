export interface GitHubPullRequestClient {
  getPullRequest(input: { repository: string; pullRequestNumber: number }): Promise<{
    title: string;
    body: string | null;
    authorLogin: string | null;
  }>;
  listPullRequestFiles(input: { repository: string; pullRequestNumber: number }): Promise<
    Array<{
      filename: string;
      status: string;
      patch?: string;
    }>
  >;
}

export interface GitHubPullRequestSnapshotInput {
  client: GitHubPullRequestClient;
  repository: string;
  pullRequestNumber: number;
}

export async function loadGitHubPullRequestSnapshot(input: GitHubPullRequestSnapshotInput) {
  const [metadata, files] = await Promise.all([
    input.client.getPullRequest({
      repository: input.repository,
      pullRequestNumber: input.pullRequestNumber,
    }),
    input.client.listPullRequestFiles({
      repository: input.repository,
      pullRequestNumber: input.pullRequestNumber,
    }),
  ]);

  return {
    repository: input.repository,
    pullRequestNumber: input.pullRequestNumber,
    title: metadata.title,
    body: metadata.body,
    authorLogin: metadata.authorLogin,
    diffFiles: files.map((file) => ({
      path: file.filename,
      status: file.status,
      patch: file.patch ?? "",
    })),
  };
}
