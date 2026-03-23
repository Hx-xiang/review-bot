# OpenClaw Review Bot 模块边界

- 状态：Active
- 类型：长期维护文档
- 最近更新：2026-03-20
- 依赖主文档：`docs/architecture/technical-architecture.md`

---

## 1. 目的

本文档只描述当前代码库里已经存在的稳定边界，不描述尚未落地的理想架构。

---

## 2. 当前稳定模块

### 2.1 `message-ingress`

文件：

- `backend/src/routes.ts`
- `backend/src/handler.ts`
- `backend/src/dingtalk/parseCommand.ts`
- `backend/src/notifications/senderContext.ts`

职责：

- 接收 `/message`
- 从文本中提取唯一 MR URL
- 构造 `senderContext`
- 生成幂等键并创建或复用任务

不负责：

- 执行 AI review
- 管理规则
- 数据库连接创建

### 2.2 `review-execution`

文件：

- `backend/src/worker-runner.ts`
- `backend/src/review/*`

职责：

- 轮询待执行任务
- 运行检查、构建 prompt、调用 AI
- 决定成功/失败状态
- 可选回写 GitLab 评论
- 触发完成通知

不负责：

- 接收 HTTP 请求
- 解析消息 payload

### 2.3 `management-query`

文件：

- `backend/src/modules/tasks/*`
- `backend/src/modules/rules/*`
- `backend/src/modules/audit/*`

职责：

- 提供任务列表、任务详情、规则管理、审计时间线查询
- 为路由层提供轻量 service

不负责：

- 评审任务执行
- 通知发送

### 2.4 `persistence`

文件：

- `backend/src/store/*`

职责：

- 定义仓储接口
- 提供 Drizzle/MySQL 实现
- 保存任务、规则、审计、快照

不负责：

- HTTP 协议
- GitLab 或 OpenRouter 调用

### 2.5 `integrations`

文件：

- `backend/src/gitlab/client.ts`
- `backend/src/notifications/notifier.ts`

职责：

- 对接 GitLab API
- 对接消息发送通道

不负责：

- 任务状态机
- 路由和参数校验

---

## 3. 依赖方向

当前建议保持以下依赖方向：

- `routes` 可以依赖 `handler`、`modules/* service`
- `handler` 可以依赖 `gitlab/client` 和 `store`
- `worker-runner` 可以依赖 `review/*`、`gitlab/client`、`store`、`notifications`
- `modules/* service` 可以依赖 `store`
- `store` 不反向依赖业务模块

---

## 4. 当前主要耦合点

- `handler.ts` 同时承担消息解析、GitLab 查询和任务编排
- `worker-runner.ts` 同时承担轮询、状态流转、通知拼装
- `review/worker.ts` 内部直接发起 OpenRouter 请求，AI provider 尚未独立抽象
- 规则管理已经入库，但还没有进入 review 主链路

这些耦合点是后续重构入口，但当前仍属于可接受范围。
