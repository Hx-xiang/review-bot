import "dotenv/config";

import { createGitHubAppClient } from "../src/adapters/github/app-client.js";
import { loadGitHubAppConfig } from "../src/adapters/github/app-config.js";
import { getRepositoryInstallationId } from "../src/adapters/github/installation.js";
import { createOctokitPullRequestClient } from "../src/adapters/github/octokit-pull-request-client.js";
import { loadGitHubPullRequestSnapshot } from "../src/adapters/github/pull-request-snapshot.js";
import { parseReadPullRequestArgs } from "../src/adapters/github/read-pr-args.js";

try {
  const { repository, pullRequestNumber } = parseReadPullRequestArgs(process.argv.slice(2));
  const config = loadGitHubAppConfig(process.env);
  const app = await createGitHubAppClient({ config });
  const installationId = await getRepositoryInstallationId({ app, repository });
  const client = createOctokitPullRequestClient({ app, installationId });
  const snapshot = await loadGitHubPullRequestSnapshot({
    client,
    repository,
    pullRequestNumber,
  });

  console.log(
    JSON.stringify(
      {
        repository: snapshot.repository,
        pullRequestNumber: snapshot.pullRequestNumber,
        title: snapshot.title,
        authorLogin: snapshot.authorLogin,
        filesChanged: snapshot.diffFiles.length,
        files: snapshot.diffFiles.map((file) => ({
          path: file.path,
          status: file.status,
          hasPatch: file.patch.length > 0,
        })),
      },
      null,
      2,
    ),
  );
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
