export interface GitHubAppInstallationLookup {
  octokit: {
    request(route: string, params: Record<string, unknown>): Promise<{ data: unknown }>;
  };
}

export interface RepositoryInstallationInput {
  app: GitHubAppInstallationLookup;
  repository: string;
}

export async function getRepositoryInstallationId(
  input: RepositoryInstallationInput,
): Promise<number> {
  const { owner, repo } = parseRepository(input.repository);
  const response = await input.app.octokit.request("GET /repos/{owner}/{repo}/installation", {
    owner,
    repo,
  });
  const data = response.data as { id: number };

  return data.id;
}

function parseRepository(repository: string): { owner: string; repo: string } {
  const [owner, repo] = repository.split("/");

  if (!owner || !repo) {
    throw new Error(`Invalid GitHub repository: ${repository}`);
  }

  return { owner, repo };
}
