# openclaw-review-bot

GitLab MR 代码评审机器人，通过 OpenClaw channel 接收钉钉 @ 命令，调用 AI 完成评审并回复结果。

## Quick Start

```bash
# from repository root
cd backend

# 1. Install dependencies
npm install

# 2. Configure environment
cp .env.example .env
# Edit .env and fill in all required values

# 3. Run tests
npm test

# 4. Start development server
npm run dev
```

## Environment Variables

| Variable | Required | Default | Description |
|---|---|---|---|
| `GITLAB_BASE_URL` | Yes | — | GitLab instance URL, e.g. `https://gitlab.example.com` |
| `GITLAB_TOKEN` | Yes | — | Bot user Personal Access Token (`read_api` for read-only; `api` for comment write-back) |
| `DINGTALK_APP_KEY` | Yes | — | DingTalk app key |
| `DINGTALK_APP_SECRET` | Yes | — | DingTalk app secret |
| `DINGTALK_WEBHOOK_TOKEN` | No | — | DingTalk webhook token (reserved, not used in current implementation) |
| `DATABASE_URL` | Yes | — | OceanBase/MySQL connection string, e.g. `mysql://user:password@host:3306/review_bot` |
| `GITLAB_COMMENT_MODE` | No | `off` | Post review comments on GitLab MR (`off` or `on`) |
| `PORT` | No | `17001` | HTTP server port |

## Supported Commands

Send the following commands in DingTalk by mentioning the bot:

| Command | Description |
|---|---|
| `@bot review <MR_URL>` | Trigger AI code review for the specified GitLab MR |
| `@bot status <task_id>` | Query the status of a previously triggered review task |

## Scripts

| Command | Description |
|---|---|
| `npm run dev` | Start development server with hot reload |
| `npm run build` | Compile TypeScript to `dist/` |
| `npm test` | Run all tests with vitest |
| `npm run typecheck` | Type-check without emitting files |

## Documentation

- [Architecture & Design](../docs/plans/2026-03-11-openclaw-review-agent-design.md)
- [Runbook](../docs/runbook.md)
