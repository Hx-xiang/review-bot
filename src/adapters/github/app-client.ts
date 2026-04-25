import { readFile } from "node:fs/promises";

import { App } from "@octokit/app";

import type { GitHubAppConfig } from "./app-config.js";

export interface GitHubAppConstructor<TApp> {
  new (options: {
    appId: number;
    privateKey: string;
    webhooks: {
      secret: string;
    };
  }): TApp;
}

export interface CreateGitHubAppClientInput<TApp> {
  config: GitHubAppConfig;
  AppClass?: GitHubAppConstructor<TApp>;
  readPrivateKey?: (path: string) => Promise<string>;
}

export async function createGitHubAppClient<TApp = App>(
  input: CreateGitHubAppClientInput<TApp>,
): Promise<TApp> {
  const AppClass = input.AppClass ?? (App as unknown as GitHubAppConstructor<TApp>);
  const readPrivateKeyFile = input.readPrivateKey ?? readPrivateKey;
  const privateKey = await readPrivateKeyFile(input.config.privateKeyPath);

  return new AppClass({
    appId: input.config.appId,
    privateKey,
    webhooks: {
      secret: input.config.webhookSecret,
    },
  });
}

async function readPrivateKey(path: string): Promise<string> {
  return readFile(path, "utf8");
}
