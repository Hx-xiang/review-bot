# openclaw-review-bot

GitLab MR 代码评审机器人后端。当前实现是一个单进程 Node.js 服务，同时承担消息接入、任务入库、后台执行、GitLab 评论回写、钉钉通知和管理接口。

## 快速入口

- 总体链路总览：[`../docs/后端链路梳理/总览.md`](../docs/%E5%90%8E%E7%AB%AF%E9%93%BE%E8%B7%AF%E6%A2%B3%E7%90%86/%E6%80%BB%E8%A7%88.md)
- 启动与装配：[`../docs/后端链路梳理/01-启动与依赖装配.md`](../docs/%E5%90%8E%E7%AB%AF%E9%93%BE%E8%B7%AF%E6%A2%B3%E7%90%86/01-%E5%90%AF%E5%8A%A8%E4%B8%8E%E4%BE%9D%E8%B5%96%E8%A3%85%E9%85%8D.md)
- 消息接入与任务提交：[`../docs/后端链路梳理/02-消息接入与任务提交.md`](../docs/%E5%90%8E%E7%AB%AF%E9%93%BE%E8%B7%AF%E6%A2%B3%E7%90%86/02-%E6%B6%88%E6%81%AF%E6%8E%A5%E5%85%A5%E4%B8%8E%E4%BB%BB%E5%8A%A1%E6%8F%90%E4%BA%A4.md)
- Review 执行与结果回传：[`../docs/后端链路梳理/03-Review执行与结果回传.md`](../docs/%E5%90%8E%E7%AB%AF%E9%93%BE%E8%B7%AF%E6%A2%B3%E7%90%86/03-Review%E6%89%A7%E8%A1%8C%E4%B8%8E%E7%BB%93%E6%9E%9C%E5%9B%9E%E4%BC%A0.md)
- 数据模型与管理接口：[`../docs/后端链路梳理/04-数据模型与管理接口.md`](../docs/%E5%90%8E%E7%AB%AF%E9%93%BE%E8%B7%AF%E6%A2%B3%E7%90%86/04-%E6%95%B0%E6%8D%AE%E6%A8%A1%E5%9E%8B%E4%B8%8E%E7%AE%A1%E7%90%86%E6%8E%A5%E5%8F%A3.md)

## 一共有几条主链路

当前后端可以拆成 9 条主链路：

| 链路 | 入口 | 终点 | 详细文档 |
|---|---|---|---|
| 1. 服务启动与依赖装配 | `src/index.ts` | HTTP 服务、worker、钉钉 Stream 全部就绪 | `01-启动与依赖装配.md` |
| 2. HTTP 消息接入 | `POST /message` | 生成 review 任务或返回友好提示 | `02-消息接入与任务提交.md` |
| 3. 钉钉 Stream 接入 | `startDingTalkStream()` | 规范化消息并进入同一任务提交流程 | `02-消息接入与任务提交.md` |
| 4. review 任务提交与去重 | `createMessageIntakeService.submit()` | 任务入库 / 复用 / 重试 | `02-消息接入与任务提交.md` |
| 5. 任务执行触发 | `runTaskNow()` 或 `startWorkerRunner()` | `queued` 任务进入 `running` | `03-Review执行与结果回传.md` |
| 6. AI review 执行 | `runReview()` | 生成结构化 `ReviewResult` | `03-Review执行与结果回传.md` |
| 7. GitLab 评论发布 | `publishFindings()` | 行级评论和 overview note 回写到 MR | `03-Review执行与结果回传.md` |
| 8. 钉钉通知回传 | `createDingTalkNotifier()` | 通过 session webhook 或 OpenAPI 回复会话 | `03-Review执行与结果回传.md` |
| 9. 查询与控制面 | `/tasks` `/rules` `/admin/api/*` | 查询任务、审计、规则和设置 | `04-数据模型与管理接口.md` |

## 每条链路的主要分支

### 1. 服务启动与依赖装配

- 配置缺失：`loadConfig()` 直接抛错，进程启动失败。
- `DIRECT_DINGTALK_STREAM_ENABLED=on`：额外启动钉钉 Stream 客户端。
- `webui/dist/index.html` 不存在：跳过静态后台托管，只保留 API。

### 2. HTTP 消息接入

- 有 `conversationId` 且成功创建任务：固定返回“已收到，正在 review，请稍候。”，避免同步响应和异步通知重复刷屏。
- 非会话请求：直接返回 intake 结果里的 `replyText`。
- 文本无法解析 / host 不支持 / MR URL 非法：不抛 500，返回友好提示。

### 3. 钉钉 Stream 接入

- 非文本消息：忽略。
- 重复 `messageId`：只返回 `duplicate=true`，不再重复发通知。
- topic 不等于 `TOPIC_ROBOT` 但 payload 满足机器人文本结构：仍然接受，兼容 fallback topic。

### 4. review 任务提交与去重

- 允许 host 列表来自环境变量 `GITLAB_BASE_URL` 和设置表 `gitlab_base_url`。
- 同一个 `projectPath:iid:headSha`：
  - `queued` / `running`：直接复用已有任务。
  - `success` / `failed`：先删除旧任务，再创建新任务。
- 入库前会先用 GitLab API 读取最新 `headSha`，保证同一 MR 新提交可以重新触发。

### 5. 任务执行触发

- 即时触发：HTTP 和钉钉 Stream 创建任务后，都会尝试调用 `runTaskNow()` 立即执行。
- 轮询兜底：`startWorkerRunner()` 每 30 秒扫描一次 `queued` 任务。
- 本地并发保护：`locallyActiveTaskIds` 防止同一进程内重复执行同一个任务。

### 6. AI review 执行

- diff 为空：直接返回空结果，不调用 OpenRouter。
- `repoPath` 为空：跳过本地 lint / typecheck / unit，检查结果记为 `skip`。
- OpenRouter 网络失败或 429/5xx：最多重试 3 次。
- AI 返回 JSON 非法：最多修复 2 次，再失败则整个任务失败。

### 7. GitLab 评论发布

- `GITLAB_COMMENT_MODE=off`：不回写 GitLab，只发钉钉结果。
- `GITLAB_COMMENT_MODE=on`：优先发布高优先级 line comment，再发布 overview note。
- 行级评论无法精确定位：回退成 overview finding，并统计 fallback 原因。

### 8. 钉钉通知回传

- 有可用 `sessionWebhook`：优先发当前会话 webhook。
- webhook 失效或发送失败：降级到钉钉 OpenAPI 群消息。
- 没有 `conversationId`：再退回默认会话或默认发送目标。

### 9. 查询与控制面

- `/tasks` / `/tasks/:id/detail` / `/tasks/:taskId/audit`：任务与审计查询。
- `/rules` / `/projects/:projectPath/...`：规则和项目绑定管理。
- `/admin/api/*`：后台视图、设置维护、手工建任务和摘要统计。

## 当前核心模块

| 模块 | 关键文件 | 作用 |
|---|---|---|
| 启动装配 | `src/index.ts` `src/bootstrap.ts` `src/config.ts` | 初始化配置、数据库、GitLab、通知器和所有入口 |
| 接入编排 | `src/routes.ts` `src/handler.ts` `src/intake/*` `src/dingtalk/stream.ts` | 接消息、解析命令、创建任务 |
| review 执行 | `src/worker-runner.ts` `src/review/*` | 拉 MR、调 AI、发布评论、更新状态 |
| 外部集成 | `src/gitlab/client.ts` `src/notifications/notifier.ts` | GitLab API、钉钉通知 |
| 持久化与查询 | `src/store/*` `src/modules/*` | 任务、审计、规则、设置、管理接口 |

## 当前已识别的可简化点

这些问题已经在详细文档中展开，适合作为后续重构切口：

1. 命令解析存在双实现：`src/dingtalk/parseCommand.ts` 与 `src/intake/command.ts`，语义接近但协议不完全一致。
2. worker 执行逻辑重复：`startWorkerRunner()` 内部执行分支与 `runQueuedTaskById()` 基本复制。
3. 规则链路只做到了“绑定 + 快照”，还没有真正进入 `buildPrompt()` 或 review 策略决策。
4. 同一个进程同时承载 HTTP、后台轮询、钉钉 Stream 和通知发送，职责偏重，后续可把执行器拆成独立 service 或 job runner。
5. 文档与实现曾出现漂移，之前 README 中存在失效链接，本次已切回当前真实结构。

## Quick Start

```bash
cd backend
npm install
cp .env.example .env
npm test
npm run dev
```

## 环境变量

| 变量 | 必填 | 默认值 | 说明 |
|---|---|---|---|
| `GITLAB_BASE_URL` | 是 | - | GitLab 实例地址 |
| `GITLAB_TOKEN` | 是 | - | GitLab 访问令牌 |
| `DATABASE_URL` | 是 | - | MySQL / OceanBase 连接串 |
| `DIRECT_DINGTALK_STREAM_ENABLED` | 否 | `off` | 是否启用钉钉 Stream 直连 |
| `DIRECT_DINGTALK_APP_KEY` | 条件必填 | - | 开启直连时必填 |
| `DIRECT_DINGTALK_APP_SECRET` | 条件必填 | - | 开启直连时必填 |
| `DINGTALK_APP_KEY` | 否 | - | 钉钉 OpenAPI fallback 所需 |
| `DINGTALK_APP_SECRET` | 否 | - | 钉钉 OpenAPI fallback 所需 |
| `GITLAB_COMMENT_MODE` | 否 | `off` | 是否回写 GitLab 评论 |
| `OPENROUTER_API_KEY` | 否 | - | AI review 所需 |
| `OPENROUTER_MODEL` | 否 | `anthropic/claude-opus-4.6` | AI 模型 |
| `PORT` | 否 | `17001` | HTTP 服务端口 |

## 常用命令

| 命令 | 说明 |
|---|---|
| `npm run dev` | 本地开发 |
| `npm run build` | 编译 TypeScript |
| `npm test` | 运行 Vitest |
| `npm run typecheck` | 严格类型检查 |
| `npm run pm2:start` | 用 pm2 启动服务 |
| `npm run pm2:restart` | 重启 pm2 服务 |
| `npm run db:generate` | 生成 Drizzle 迁移 |
| `npm run db:migrate` | 执行数据库迁移 |

## 日志

- 单机直接运行时，进程的 `stdout` 和 `stderr` 会自动镜像到仓库根目录 `logs/`。
- 日志按本地日期切分，文件名格式为 `logs/YYYY-MM-DD.log`。
- 这个机制会覆盖现有 `console.*` 输出和 Fastify 默认日志输出，适合本地排查和轻量部署。
- PM2 模式下仍然保留它自己的日志文件配置，二者可以同时存在。
