# OpenClaw Review Bot 技术架构

- 状态：Active
- 类型：长期维护文档
- 最近更新：2026-03-20
- 适用范围：`openclaw-review` 仓库当前实现

---

## 1. 系统定位

当前系统是一个单进程的 review-bot 后端，负责：

- 接收来自 OpenClaw 上游的消息请求
- 从消息中提取唯一合法的 GitLab MR 链接
- 基于 `projectPath:iid:headSha` 去重并创建评审任务
- 异步执行 GitLab 拉取、检查、AI 评审和可选评论回写
- 将结果回复到当前钉钉会话
- 提供任务、规则、审计等查询接口

---

## 2. 外部依赖

- OpenClaw：消息入口和兜底消息发送
- DingTalk：消息来源和结果接收方
- GitLab：MR 元数据、变更和评论回写
- OpenRouter：AI 评审生成
- MySQL / OceanBase：任务、规则、审计数据持久化

---

## 3. 当前运行模型

启动入口位于 `backend/src/index.ts`。进程启动后会同时完成两件事：

1. 启动 Fastify HTTP 服务
2. 启动 `worker-runner.ts` 的后台轮询

当前不是“多 agent / 多服务”部署，而是一个 Node.js 进程内同时承载接入、编排、执行和通知。

```mermaid
flowchart TD
    A[DingTalk 消息] --> B[OpenClaw 上游转发]
    B --> C[POST /message]
    C --> D[routes.ts]
    D --> E[handler.ts]
    E --> F[parseCommand.ts]
    E --> G[GitLabClient.getMergeRequest]
    E --> H[TaskRepo]
    H --> I[(MySQL / OceanBase)]

    J[index.ts] --> K[bootstrap.ts]
    K --> L[GitLabClient]
    K --> M[Drizzle Repositories]
    K --> N[notifier.ts]

    J --> O[worker-runner.ts]
    O --> H
    O --> P[review/worker.ts]
    P --> L
    P --> Q[runChecks.ts]
    P --> R[buildPrompt.ts]
    P --> S[OpenRouter]
    O --> T[publishFindings.ts]
    T --> L
    O --> N
```

---

## 4. 代码分层

### 4.1 启动与装配层

文件：

- `backend/src/index.ts`
- `backend/src/bootstrap.ts`
- `backend/src/config.ts`

职责：

- 加载环境变量
- 初始化 GitLab client、数据库连接、repositories、notifier
- 启动 HTTP 服务和后台 worker

### 4.2 接入层

文件：

- `backend/src/routes.ts`
- `backend/src/handler.ts`
- `backend/src/dingtalk/parseCommand.ts`
- `backend/src/notifications/senderContext.ts`

职责：

- 暴露 `/message`、`/tasks`、`/rules`、`/audit`、`/health`
- 解析消息和发送者上下文
- 校验 MR URL、获取 head SHA、创建或复用任务

### 4.3 执行层

文件：

- `backend/src/worker-runner.ts`
- `backend/src/review/worker.ts`
- `backend/src/review/buildPrompt.ts`
- `backend/src/review/runChecks.ts`
- `backend/src/review/publishFindings.ts`

职责：

- 每 30 秒轮询 `queued` 任务
- 读取 MR 与 changes
- 执行 lint / typecheck / unit 检查
- 调用 OpenRouter 生成结构化评审结果
- 可选回写 GitLab 评论并触发消息通知

### 4.4 数据与查询层

文件：

- `backend/src/store/*`
- `backend/src/modules/tasks/*`
- `backend/src/modules/rules/*`
- `backend/src/modules/audit/*`

职责：

- 提供任务、规则、审计、规则快照的仓储实现
- 通过 Drizzle 映射 MySQL / OceanBase
- 为查询路由提供轻量 service

### 4.5 外部集成层

文件：

- `backend/src/gitlab/client.ts`
- `backend/src/notifications/notifier.ts`

职责：

- GitLab API 访问
- 会话 webhook 发送
- 使用 `openclaw message send` 作为兜底通知通道

---

## 5. 当前关键数据流

### 5.1 Review 触发

1. OpenClaw 调用 `POST /message`
2. `routes.ts` 构造 `senderContext`
3. `handler.ts` 调用 `parseCommand()` 提取唯一 MR URL
4. `handler.ts` 通过 GitLab 读取当前 `headSha`
5. 使用 `projectPath:iid:headSha` 作为幂等键入库
6. 同步返回“已收到，正在 review，请稍候。”

### 5.2 Review 执行

1. `worker-runner.ts` 轮询 `queued` 任务
2. 任务切换到 `running`
3. `review/worker.ts` 拉取 MR 和 diff
4. 构建 prompt 并调用 OpenRouter
5. 生成 `ReviewResult`
6. 若 `GITLAB_COMMENT_MODE=on`，发布行级评论和总评
7. 更新任务状态为 `success` 或 `failed`
8. 通过 notifier 回复钉钉会话

---

## 6. 当前约束

- 消息触发协议是 URL-first，不支持 `status` 文本命令
- 同一条消息只支持一个 MR 链接
- 生产持久化是 MySQL / OceanBase，不是 SQLite
- worker 当前采用固定 30 秒轮询，不是队列驱动
- 规则、审计和任务查询接口已落地，但规则尚未真正参与 review prompt 生成

---

## 7. 目标演进方向

当前系统已经具备 control plane 的雏形，但 review 执行仍然写死在 `review/worker.ts` 中。

后续推荐演进为：

- 控制面继续由当前 backend 承担
- review 执行抽象为可插拔 `ReviewEngine`
- 默认保留 `api-engine`
- 增量引入 `sandbox-engine`
- 用 `review profile` 和 `skill package` 承接后台配置

这样可以同时满足：

- 后台配置模型
- 后台配置 review skill
- 项目级执行策略绑定
- 轻量 review 与深度 review 并存

详细设计见：

- `docs/architecture/review-execution-evolution.md`

---

## 8. 维护原则

以下变化发生时，应同步更新本文档：

- 路由入口变化
- 执行模型变化
- 存储方案变化
- 外部依赖变化
- 目录和模块职责发生明显调整
