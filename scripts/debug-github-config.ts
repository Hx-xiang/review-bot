import "dotenv/config";

import { loadGitHubAppConfig } from "../src/adapters/github/app-config.js";

const config = loadGitHubAppConfig(process.env);

console.log(
  JSON.stringify(
    {
      appId: config.appId,
      webhookSecret: config.webhookSecret,
      privateKeyPath: config.privateKeyPath,
    },
    null,
    2,
  ),
);
