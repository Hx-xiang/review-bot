export interface GitHubAppConfigEnv {
  GITHUB_APP_ID?: string;
  GITHUB_WEBHOOK_SECRET?: string;
  GITHUB_PRIVATE_KEY_PATH?: string;
}

export interface GitHubAppConfig {
  appId: number;
  webhookSecret: string;
  privateKeyPath: string;
}

export function loadGitHubAppConfig(env: GitHubAppConfigEnv): GitHubAppConfig {
  const appIdValue = env.GITHUB_APP_ID;
  const webhookSecret = env.GITHUB_WEBHOOK_SECRET;
  const privateKeyPath = env.GITHUB_PRIVATE_KEY_PATH;
  const missing = [
    ["GITHUB_APP_ID", appIdValue],
    ["GITHUB_WEBHOOK_SECRET", webhookSecret],
    ["GITHUB_PRIVATE_KEY_PATH", privateKeyPath],
  ]
    .filter(([, value]) => !value)
    .map(([key]) => key);

  if (missing.length > 0) {
    throw new Error(`Missing GitHub App config: ${missing.join(", ")}`);
  }

  if (!appIdValue || !webhookSecret || !privateKeyPath) {
    throw new Error(`Missing GitHub App config: ${missing.join(", ")}`);
  }

  const appId = Number(appIdValue);

  if (!Number.isInteger(appId) || appId <= 0) {
    throw new Error("GITHUB_APP_ID must be a number");
  }

  return {
    appId,
    webhookSecret,
    privateKeyPath,
  };
}
