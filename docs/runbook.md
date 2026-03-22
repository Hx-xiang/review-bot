# OpenClaw Review Bot — Runbook

GitLab MR 代码评审机器人，通过 OpenClaw channel 接收钉钉消息，调用 AI 完成评审并回复结果。

---

## 环境变量清单

| 变量名 | 必填 | 默认值 | 用途 |
|---|---|---|---|
| `GITLAB_BASE_URL` | 必填 | — | GitLab 实例地址，如 `https://gitlab.example.com` |
| `GITLAB_TOKEN` | 必填 | — | Bot 用户 Personal Access Token（需 `read_api` 权限，回写评论需 `api`） |
| `DINGTALK_APP_KEY` | 必填 | — | 钉钉应用 App Key |
| `DINGTALK_APP_SECRET` | 必填 | — | 钉钉应用 App Secret |
| `DINGTALK_WEBHOOK_TOKEN` | 选填 | — | 钉钉 Webhook Token（保留字段，当前实现不使用） |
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

在钉钉 @ 机器人后发送以下命令：

### `review`

触发对指定 GitLab MR 的代码评审。

```
@bot review <MR_URL>
```

- `MR_URL`：完整的 GitLab MR 地址，如 `https://gitlab.example.com/group/repo/-/merge_requests/42`
- 同一 MR + head SHA 重复触发时自动去重，返回已有任务 ID
- 评审结果异步回复到当前钉钉会话

### `status`

查询指定任务的当前状态。

```
@bot status <task_id>
```

- `task_id`：`review` 命令返回的任务 ID
- 返回状态：`queued` / `running` / `success` / `failed` / `failed_timeout`

---

## 常见问题

### Token 过期或无效
**现象**：GitLab API 返回 `401 Unauthorized`，任务状态变为 `failed`。
**处理**：在 GitLab 用户设置中重新生成 Personal Access Token，更新 `.env` 中的 `GITLAB_TOKEN`，重启服务。

### GitLab 403 Forbidden
**现象**：能连接 GitLab 但无法读取 MR 信息。
**处理**：检查 Bot 账号是否有目标项目的 `Reporter` 以上权限；若需回写评论（`GITLAB_COMMENT_MODE=on`），需要 `Developer` 权限且 Token 包含 `api` scope。

### OpenRouter 超时
**现象**：任务停留在 `running` 超过 20 分钟后变为 `failed_timeout`。
**处理**：
1. 检查 OpenRouter API Key 配额是否耗尽
2. 检查网络连通性（国内环境可能需要代理）
3. 确认 MR 体量不超过模型上下文窗口（建议单次评审 diff 不超过 4000 行）

---

## 架构图

```
钉钉 → OpenClaw channel → handler.ts
                              ↓
                         TaskRepo (SQLite)
                              ↓
                       worker-runner.ts
                         ↙         ↘
               GitLabClient      OpenRouter AI
                    ↓                  ↓
               MR changes          Review结果
                         ↘        ↙
                          格式化回复
                              ↓
                           钉钉消息
```

### 组件说明

| 组件 | 文件 | 职责 |
|---|---|---|
| handler.ts | `src/handler.ts` | 解析命令、幂等检查、入队或拒绝 |
| TaskRepo | `src/store/taskRepo.ts` | SQLite 任务状态持久化 |
| worker-runner.ts | `src/worker-runner.ts` | 调度并执行评审 Worker |
| review/worker.ts | `src/review/worker.ts` | AI 评审主逻辑 |
| GitLabClient | `src/gitlab/client.ts` | GitLab v4 API 封装 |
