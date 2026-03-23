# OpenClaw Review Bot — Runbook

GitLab MR 代码评审机器人，通过 OpenClaw channel 接收钉钉消息，调用 AI 完成评审并回复结果。

---

## 环境变量清单

| 变量名 | 必填 | 默认值 | 用途 |
|---|---|---|---|
| `GITLAB_BASE_URL` | 必填 | — | GitLab 实例地址，如 `https://gitlab.example.com` |
| `GITLAB_TOKEN` | 必填 | — | Bot 用户 Personal Access Token（需 `read_api` 权限，回写评论需 `api`） |
| `DIRECT_DINGTALK_STREAM_ENABLED` | 选填 | `off` | 是否启用 backend 直连钉钉 Stream 机器人 |
| `DIRECT_DINGTALK_APP_KEY` | 启用直连时必填 | — | backend 直连钉钉机器人的 App Key |
| `DIRECT_DINGTALK_APP_SECRET` | 启用直连时必填 | — | backend 直连钉钉机器人的 App Secret |
| `DINGTALK_WEBHOOK_TOKEN` | 选填 | — | 钉钉 Webhook Token（保留字段，当前实现不使用） |
| `OPENROUTER_API_KEY` | 选填 | — | AI 评审调用凭证；未配置时请求评审会在执行阶段失败 |
| `OPENROUTER_MODEL` | 选填 | `anthropic/claude-opus-4.6` | OpenRouter 模型名称 |
| `DATABASE_URL` | 必填 | — | MySQL / OceanBase 连接串 |
| `GITLAB_COMMENT_MODE` | 选填 | `off` | 是否回写 GitLab MR 评论（`off` \| `on`） |
| `PORT` | 选填 | `17001` | HTTP 服务端口（用于 `/health`、`/message` 等 HTTP 端点） |

---

## 本地启动步骤

```bash
# 1. 安装依赖
npm install

# 2. 配置环境变量
cp .env.example .env
# 编辑 .env，填入所有必填项

# 3. 类型检查
npm run typecheck

# 4. 运行测试
npm test

# 5. 启动开发模式
npm run dev
```

---

## 支持的命令

当前消息识别是 **URL-first**：

- 只要消息中包含且仅包含一个合法 GitLab MR 链接，就会触发 review
- 可以带自然语言前后缀，例如：`帮我看下 https://git-web.shulex-tech.com/group/repo/-/merge_requests/123`
- 当前不再支持 `status` 文本命令

### 支持输入

触发对指定 GitLab MR 的代码评审：

```
<MR_URL>
```

- `MR_URL`：完整的 GitLab MR 地址，如 `https://gitlab.example.com/group/repo/-/merge_requests/42`
- 同一 MR + head SHA 重复触发时自动去重，返回已有任务 ID
- 评审结果异步回复到当前钉钉会话

### 当前不支持

- `status` 文本命令
- 同一条消息同时处理多个 MR 链接
- 非 GitLab MR 类型链接
- 非 `https://git-web.shulex-tech.com` 域名链接

---

## 常见问题

### Token 过期或无效
**现象**：GitLab API 返回 `401 Unauthorized`，任务状态变为 `failed`。
**处理**：在 GitLab 用户设置中重新生成 Personal Access Token，更新 `.env` 中的 `GITLAB_TOKEN`，重启服务。

### GitLab 403 Forbidden
**现象**：能连接 GitLab 但无法读取 MR 信息。
**处理**：检查 Bot 账号是否有目标项目的 `Reporter` 以上权限；若需回写评论（`GITLAB_COMMENT_MODE=on`），需要 `Developer` 权限且 Token 包含 `api` scope。

### OpenRouter 超时
**现象**：评审执行长时间无结果，最终失败或返回 OpenRouter 请求错误。
**处理**：
1. 检查 OpenRouter API Key 配额是否耗尽
2. 检查网络连通性（国内环境可能需要代理）
3. 确认 MR 体量不超过模型上下文窗口（建议单次评审 diff 不超过 4000 行）

### 数据库连接失败
**现象**：服务启动时报 `DATABASE_URL` 缺失或 MySQL 连接失败。
**处理**：
1. 确认 `.env` 中 `DATABASE_URL` 已配置
2. 确认目标 MySQL / OceanBase 实例可访问
3. 若 schema 未初始化，先执行 `npm run db:generate` 与 `npm run db:migrate`

---

## 架构图

``` 
钉钉消息
   ↓
OpenClaw channel / 上游转发
   ↓
POST /message (Fastify routes)
   ↓
handler.ts
   ↓
parseCommand.ts + GitLabClient.getMergeRequest()
   ↓
TaskRepo / Drizzle Repositories
   ↓
MySQL / OceanBase

后台轮询 worker-runner.ts
   ↓
runReview()
   ├─ GitLabClient.getMergeRequestChanges()
   ├─ runChecks()
   ├─ buildPrompt()
   └─ OpenRouter API
   ↓
publishFindings() / notifier.ts
   ↓
钉钉会话回复
```

### 组件说明

| 组件 | 文件 | 职责 |
|---|---|---|
| `handler.ts` | `backend/src/handler.ts` | 解析消息、生成幂等键、创建或复用任务 |
| `routes.ts` | `backend/src/routes.ts` | 暴露 `/message`、`/tasks`、`/rules`、`/audit`、`/health` |
| `TaskRepo` | `backend/src/store/*` | 任务、规则、审计等数据访问；生产实现基于 Drizzle + MySQL |
| `worker-runner.ts` | `backend/src/worker-runner.ts` | 每 30 秒轮询队列并执行评审 |
| `review/worker.ts` | `backend/src/review/worker.ts` | 拉取 MR、执行 checks、构造 prompt、调用 OpenRouter |
| `notifier.ts` | `backend/src/notifications/notifier.ts` | 通过 session webhook 或 `openclaw message send` 回消息 |
