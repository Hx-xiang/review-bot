export interface ReadPullRequestArgs {
  repository: string;
  pullRequestNumber: number;
}

export function parseReadPullRequestArgs(args: string[]): ReadPullRequestArgs {
  const [repository, pullRequestNumberValue] = args;

  if (!repository || !pullRequestNumberValue) {
    throw new Error("usage: npm run github:read-pr -- <owner/repo> <pull_request_number>");
  }

  const pullRequestNumber = Number(pullRequestNumberValue);

  if (!Number.isInteger(pullRequestNumber) || pullRequestNumber <= 0) {
    throw new Error("pull_request_number must be a positive integer");
  }

  return {
    repository,
    pullRequestNumber,
  };
}
