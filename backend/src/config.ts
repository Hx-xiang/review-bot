export interface AppConfig {
  gitlabBaseUrl: string
  gitlabToken: string
  dingtalkAppKey: string
  dingtalkAppSecret: string
  dingtalkWebhookToken: string
  gitlabCommentMode: 'off' | 'on'
  port: number
  openrouterApiKey?: string
  openrouterModel: string
  databaseUrl: string
}

export function loadConfig(env: Record<string, string | undefined>): AppConfig {
  const required = ['GITLAB_BASE_URL', 'GITLAB_TOKEN', 'DINGTALK_APP_KEY', 'DINGTALK_APP_SECRET', 'DATABASE_URL'] as const
  for (const key of required) {
    if (!env[key]) {
      throw new Error(`Missing required environment variable: ${key}`)
    }
  }

  return {
    gitlabBaseUrl: env['GITLAB_BASE_URL']!.replace(/\/$/, ''),
    gitlabToken: env['GITLAB_TOKEN']!,
    dingtalkAppKey: env['DINGTALK_APP_KEY']!,
    dingtalkAppSecret: env['DINGTALK_APP_SECRET']!,
    dingtalkWebhookToken: env['DINGTALK_WEBHOOK_TOKEN'] ?? '',
    gitlabCommentMode: (env['GITLAB_COMMENT_MODE'] === 'on' ? 'on' : 'off'),
    port: env['PORT'] ? parseInt(env['PORT'], 10) : 17001,
    openrouterApiKey: env['OPENROUTER_API_KEY'],
    openrouterModel: env['OPENROUTER_MODEL'] || 'anthropic/claude-opus-4.6',
    databaseUrl: env['DATABASE_URL']!,
  }
}
