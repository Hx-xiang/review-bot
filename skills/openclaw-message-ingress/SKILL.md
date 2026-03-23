---
name: openclaw-message-ingress
description: Maintain and evolve the OpenClaw message ingress for the review-bot project. Use when adding or changing bot commands, modifying OpenClaw message parsing, extending senderContext mapping, refactoring message-to-task handoff, or 调整消息入口、命令解析、上下文映射、同步回复策略。
---

# OpenClaw 消息入口 Skill

当你在这个仓库里处理 review-bot 的消息入口链路时，使用这个 skill。

## 先读这些文档

在改动这块之前，先读：

1. `docs/architecture/message-ingress.md`
2. `docs/architecture/module-boundaries.md`
3. `docs/architecture/technical-architecture.md`

然后再检查当前实现：

- `backend/src/routes.ts`
- `backend/src/handler.ts`
- `backend/src/dingtalk/parseCommand.ts`
- `backend/src/notifications/senderContext.ts`

## 目标

保持消息入口层**薄、稳、可维护**。

它应该负责：

- 解析命令
- 提取发送人 / 会话上下文
- 调用正确的 use case
- 返回简洁的同步回复

它不应该演变成：

- 任务编排中心
- 评审执行中心
- AI 调用入口
- 持久化策略承载层

## 核心规则

### 1. 守住 ingress 边界

如果一个改动引入了以下逻辑：

- 幂等策略
- 任务生命周期流转
- review 执行编排
- GitLab API 编排
- AI 调用

优先把这些逻辑放进：

- `task-orchestration`
- `review-engine`

而不是继续塞进 `handler.ts`。

### 2. `SenderContext` 保持最小化

`SenderContext` 只保留：

- 回复路由所需信息
- 轻量身份信息

不要把它变成原始 payload 的垃圾桶。

### 3. 命令语法解析和业务处理分离

约束如下：

- `parseCommand()` 只做语法解析
- command dispatch 保持薄
- 业务决策尽量下沉到 use case

### 4. 改行为就改文档

如果改动影响以下任一内容，必须同步更新 `docs/architecture/message-ingress.md`：

- 支持的命令
- 请求 / 响应协议
- `senderContext` 映射规则
- 同步回复行为
- ingress 职责边界

如果影响架构边界，也同步更新：

- `docs/architecture/module-boundaries.md`
- `docs/architecture/technical-architecture.md`

## 工作流

修改这块时，按下面顺序执行：

1. 先读 ingress 相关文档。
2. 判断这次改动属于哪一类：
   - 语法 / 命令解析
   - 消息上下文映射
   - 同步回复格式
   - 命令分发
   - message → task handoff 重构
3. 用**最小改动**完成需求，同时尽量保持模块边界清晰。
4. 补充或更新相关测试。
5. 如果行为或协议变了，更新文档。
6. 如果边界变了，更新架构文档。

## 常见改动模式

### 新增一个命令

至少做这些事：

1. 扩展 `parseCommand()`
2. 更新 handler / dispatch 分发逻辑
3. 添加合法 / 非法输入测试
4. 在 `message-ingress.md` 中记录新命令
5. 判断这个命令属于已有 use case，还是需要新增 use case

### 扩展 sender context

至少做这些事：

1. 先说明为什么这个字段对“回复路由 / 轻量身份 / 会话关联”是必要的
2. 在请求 DTO 和 `SenderContext` 中新增字段
3. 更新 `createSenderContext()` 映射
4. 更新文档
5. 避免把无关原始 payload 直接塞进去

### 重构 message-to-task handoff

优先朝这个方向改：

- handler 更薄
- use case 更清晰
- task orchestration 拥有幂等与生命周期策略

避免朝这个方向改：

- `handler.ts` 里继续增加 repo/client 分支判断
- route 层继续堆业务逻辑
- 在 ingress 层直接拼 review execution

## 验证清单

在声称完成之前，至少确认：

- 现有命令解析没有回归
- 非法输入仍然返回预期帮助或错误
- sender context 解析仍然正确
- message → task handoff 行为没有被破坏
- 如果行为变化，文档已经同步更新

## 仓库特定约束

这个仓库的长期目标是稳定拆分出三个核心模块：

- `message-ingress`
- `task-orchestration`
- `review-engine`

所以每一次 ingress 改动，都要反问一句：

> 这次改动是在帮助边界清晰，还是在继续把职责堆回入口层？

如果答案是后者，就应该回退一步，重新设计落点。
