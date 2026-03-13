# openclaw-review-bot

GitLab MR review bot with DingTalk notifications. Listens for GitLab webhook events and posts review summaries to DingTalk.

## Quick Start

```bash
# 1. Install dependencies
npm install

# 2. Configure environment
cp .env.example .env
# Edit .env and fill in all required values

# 3. Start development server
npm run dev
```

## Environment Variables

| Variable | Required | Default | Description |
|---|---|---|---|
| `GITLAB_BASE_URL` | Yes | — | GitLab instance URL, e.g. `https://gitlab.example.com` |
| `GITLAB_TOKEN` | Yes | — | Bot user personal access token |
| `DINGTALK_APP_KEY` | Yes | — | DingTalk app key |
| `DINGTALK_APP_SECRET` | Yes | — | DingTalk app secret |
| `DINGTALK_WEBHOOK_TOKEN` | No | — | DingTalk webhook token (optional) |
| `GITLAB_COMMENT_MODE` | No | `off` | Whether the bot posts comments on GitLab MRs (`off` or `on`) |
| `PORT` | No | `3000` | HTTP server port |

## Scripts

| Command | Description |
|---|---|
| `npm run dev` | Start development server with hot reload |
| `npm run build` | Compile TypeScript to `dist/` |
| `npm test` | Run all tests with vitest |
| `npm run typecheck` | Type-check without emitting files |
