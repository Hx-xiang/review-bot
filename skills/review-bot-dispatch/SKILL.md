---
name: review-bot-dispatch
description: Use when handling chat-triggered `review <MR_URL>` commands for this project and you need each review submission to run in a fresh isolated context, suppress parent-session chatter, and let review-bot own the final user-visible result.
---

# Review Bot Dispatch Skill

这个 skill 约束的是 **OpenClaw 主 agent 如何发起 review-bot 请求**，不是 review-bot 服务本身。

## 目标

当用户发送：

- `review <MR_URL>`

应满足：

1. **每次 review 都使用新的隔离上下文**
2. **父会话静默**，不回 `taskId`、不回“我来帮你查”
3. **最终只保留 review-bot 的结果消息**

## 规则

### 1. review 命令必须走一次性隔离 session

不要在主会话里直接完成 review 提交。

必须：

- 使用 `sessions_spawn`
- `runtime: "subagent"`
- `mode: "run"`
- `cleanup: "delete"`

### 2. 父会话不允许回 taskId

命中 `review <MR_URL>` 后，主会话：

- 不要回复 `已提交，任务 ID...`
- 不要回复 `status <taskId>`
- 不要补解释性文案
- 提交完隔离任务后直接结束本轮，**使用 `sessions_yield({ message: "NO_REPLY" })` 静默结束**
- 不要把 `NO_REPLY` 当普通 assistant 文本输出，避免流式阶段泄漏 `NO`

### 3. 隔离 session 只负责“提交 review 请求”

隔离 session 做这些事：

1. 优先从 `~/.openclaw/state/dingtalk-connector/latest-context.json` 读取 sender context；缺失时再回退 gateway 日志
2. 调 `POST http://localhost:17001/message`
3. 如果返回 `taskId`，成功时**不输出任何用户可见文本**
4. 只有在提交失败时，才输出一条简短错误

也就是说：

- 成功提交 → chat 侧不出现 taskId 提示
- 失败提交 → 才让用户看到错误

### 4. 静默必须走会话层，不走空文本

父会话在 `sessions_spawn` 成功后，必须：

- 调用 `sessions_yield({ message: "NO_REPLY" })`

不要：

- 直接输出 `NO_REPLY`
- 直接完全无回复收尾

原因：

- 普通文本 `NO_REPLY` 可能在流式阶段泄漏成 `NO`
- 完全无回复会让 DingTalk connector 误判为“纯媒体消息”，生成默认提示“媒体已发送”

### 4. 最终结果交给 review-bot 自己发送

不要让主会话或隔离 session 再重复转述最终结果。

用户可见结果应来自：

- review-bot notifier

## 建议的 spawn 任务内容

父会话在命中 review 时，使用 `sessions_spawn` 提交一个一次性任务。任务应明确要求子 session：

- 提取 `senderStaffId` / `senderDingtalkId` / `conversationId` / 可用的 `sessionWebhook`（优先读 `~/.openclaw/state/dingtalk-connector/latest-context.json`）
- 调用 review-bot `/message`
- 若成功拿到 `taskId`，直接正常退出，不输出任何文本
- 若失败，返回一句简短错误
- 不要输出 taskId 给用户
- 不要输出“正在等待”之类的中间状态

## 为什么这样做

这样可以同时解决两个问题：

1. **上下文污染**：每次 review 不再继承主会话历史
2. **消息过多**：不会再出现主 agent 自己补一条 `已提交，任务 ID...`

## 注意

- 这个 skill 只约束 `review <MR_URL>` 的发起方式
- `status <taskId>` 仍可在主会话正常处理
- 真正钉钉 @ 的问题是另一条链路，和这个 skill 分开处理
