# OpenClaw Message Ingress 文档

- 状态：Active
- 类型：长期维护文档
- 最近更新：2026-03-17
- 关联模块：`message-ingress`、`task-orchestration`
- 关联文档：
  - `docs/architecture/technical-architecture.md`
  - `docs/architecture/module-boundaries.md`

---

## 1. 文档目的

本文档描述 review-bot 项目中 **OpenClaw 消息入口** 的职责、协议、上下文映射规则与演进约束。

它回答的问题包括：

- 系统如何接收外部消息
- 当前支持哪些命令
- 请求体字段如何映射到内部上下文
- 消息入口层该做什么，不该做什么
- 后续新增命令、扩展渠道时应遵守什么边界

本文档是项目级规范，不替代 skill。

---

## 2. 模块定位

`message-ingress` 是 review-bot 的外部消息接入边界。

当前主要承担：

- 接收来自 OpenClaw 转入的消息请求
- 解析文本命令
- 抽取发送人/会话上下文
- 将消息输入转换为内部用例输入
- 返回同步响应文本

当前代码主要分布在：

- `backend/src/handler.ts`
- `backend/src/dingtalk/parseCommand.ts`
- `backend/src/notifications/senderContext.ts`
- `backend/src/routes.ts` 中 `/message` 路由

---

## 3. 当前入口协议

### 3.1 HTTP 入口

当前消息入口通过：

- `POST /message`

请求体由 OpenClaw 或上游系统构造，当前使用的字段如下：

```ts
interface MessageRequestBody {
  text: string
  senderId?: string
  senderStaffId?: string
  senderDingtalkId?: string
  senderNick?: string
  conversationId?: string
  sessionWebhook?: string
  sessionWebhookExpiredAt?: number
}
```

### 3.2 响应结构

当前返回：

```ts
interface MessageResponseBody {
  replyText: string
  taskId?: string
}
```

说明：

- `replyText` 用于同步响应上游
- `taskId` 在成功创建或命中任务时返回，便于调用方做后续追踪

---

## 4. 当前命令协议

### 4.1 支持命令

当前仅支持两类命令：

#### `review`

格式：

```text
@bot review <MR_URL>
review <MR_URL>
```

语义：

- 创建或复用一个针对指定 MR 的评审任务
- 幂等键以 `projectPath:iid:headSha` 为基础
- 如果同一 MR 的当前 head SHA 已存在成功/运行中任务，则优先复用

#### `status`

格式：

```text
@bot status <task_id>
status <task_id>
```

语义：

- 查询指定任务状态
- 返回 task id、状态、MR 地址等简要信息

### 4.2 Mention 处理

当前 `parseCommand()` 会去掉开头的一个 mention：

```text
@xxx review <MR_URL>
```

会被规范化为：

```text
review <MR_URL>
```

### 4.3 非法输入策略

当前策略较简单：

- 空文本：视为非法命令
- 未知 action：返回帮助文本
- `review` 缺少或不是 URL：返回帮助文本或解析错误
- `status` 缺少 taskId：返回帮助文本

后续可进一步细化为结构化错误码，但当前先保持文本响应。

---

## 5. senderContext 映射规则

### 5.1 内部模型

当前内部使用：

```ts
interface SenderContext {
  staffId?: string
  dingtalkId?: string
  nick?: string
  conversationId?: string
  sessionWebhook?: string
  sessionWebhookExpiredAt?: number
}
```

### 5.2 映射来源

`createSenderContext()` 的映射规则如下：

- `staffId <- senderStaffId ?? senderId`
- `dingtalkId <- senderDingtalkId`
- `nick <- senderNick`
- `conversationId <- conversationId`
- `sessionWebhook <- sessionWebhook`
- `sessionWebhookExpiredAt <- sessionWebhookExpiredAt`

### 5.3 映射目的

这些字段的主要用途：

- **conversationId**：优先作为回复目标
- **staffId**：在群会话中用于 @ 触发人
- **dingtalkId**：作为用户身份补充信息
- **sessionWebhook**：为后续更原生的会话回复能力预留

### 5.4 设计原则

`SenderContext` 只保存“回复和追踪所需的最小上下文”，不承担业务状态。

不应在此对象中堆积：

- 大段原始 payload
- 任务级策略信息
- GitLab 项目信息
- AI 执行参数

---

## 6. message-ingress 的职责边界

### 6.1 应该做的事情

消息入口层应负责：

- 文本命令解析
- 基础参数校验
- senderContext 提取
- 调用任务编排用例
- 格式化同步回复

### 6.2 不应该做的事情

消息入口层不应长期承担：

- 任务幂等策略本身
- 任务状态流转策略
- 评审执行逻辑
- GitLab API 复杂访问逻辑
- AI 调用逻辑
- 规则注入逻辑

当前 `handler.ts` 仍承担了部分上述职责，属于过渡态。

---

## 7. 当前实际处理流程

### 7.1 review 命令流

```text
POST /message
  -> createSenderContext(body)
  -> handleMessage(text, senderContext)
  -> parseCommand(text)
  -> parse MR URL
  -> GitLabClient.getMergeRequest(projectPath, iid)
  -> extract key(projectPath:iid:headSha)
  -> repo.findByKey(key)
  -> create task / reuse task / retry failed task
  -> return replyText + taskId
```

### 7.2 status 命令流

```text
POST /message
  -> createSenderContext(body)
  -> handleMessage(text, senderContext)
  -> parseCommand(text)
  -> repo.getTask(taskId)
  -> return task status text
```

### 7.3 现状判断

从严格模块边界看，当前 `handleMessage()` 已经超出纯 ingress 职责，混入了 task orchestration 的一部分逻辑。

这在当前阶段可接受，但后续应拆出独立 usecase。

---

## 8. 回复策略

### 8.1 同步回复

消息入口的同步回复应满足：

- 足够短，便于聊天场景查看
- 对用户可直接理解
- 明确说明任务是否创建成功 / 是否命中缓存 / 是否执行失败
- 在可能时返回 `task id`

### 8.2 异步回复

异步回复不属于 message-ingress 本身，而属于 notification / task execution 链路。

message-ingress 只负责：

- 保存足够的 senderContext
- 为后续异步通知提供目标信息

### 8.3 文案约束

消息入口回复文案应强调：

- 结果是否已开始执行
- 是否是缓存命中
- 如何继续跟踪任务

避免：

- 把内部实现细节暴露给用户
- 暴露不必要的异常堆栈
- 输出过长技术日志

---

## 9. 幂等与重试约定

虽然“幂等策略”本身更属于 `task-orchestration`，但消息入口必须理解以下外部行为：

### 9.1 review 幂等语义

同一 MR 的同一 `headSha` 应视为同一评审输入。

当前幂等键：

```text
projectPath:iid:headSha
```

### 9.2 不同状态下的对外行为

- 已成功：返回缓存结果摘要
- 运行中：返回“正在审查中”
- 已失败：删除旧失败任务并重新提交
- 不存在：创建新任务

### 9.3 入口层约束

入口层应感知这些外部语义，但后续应把判定逻辑逐步下沉到 `task-orchestration`。

---

## 10. 扩展规则

### 10.1 新增命令时必须同步更新

新增消息命令时，应同时更新：

1. `parseCommand()` 或替代解析器
2. `message-ingress` 文档
3. 相应用例入口
4. 测试用例
5. 如有需要，repo 内 skill

### 10.2 新增渠道时必须保证上下文模型稳定

如果后续支持非钉钉来源，原则是：

- 外部 payload 可以不同
- 但进入系统后的 `SenderContext` 应尽量稳定
- 不要让业务逻辑到处判断“这是钉钉 / 这是别的来源”

### 10.3 命令解析与业务编排分离

后续优化方向：

- `parseCommand()` 只做语法解析
- `handler` / usecase 只做业务入口分发
- 任务创建、重试、状态查询下沉到 `task-orchestration`

---

## 11. 推荐后续拆分

### Phase 1

把 `handleMessage()` 拆成：

- `parse incoming message`
- `dispatch command`
- `create review task usecase`
- `get task status usecase`

### Phase 2

引入更清晰的 DTO：

- `CreateReviewTaskInput`
- `GetTaskStatusInput`
- `MessageContext`

### Phase 3

如果消息来源变复杂，再考虑引入：

- command registry
- channel-specific ingress adapter
- richer response strategy

---

## 12. 当前结论

对于 review-bot 而言，OpenClaw 消息入口已经不是一个“简单解析函数”，而是一个需要长期维护的项目级模块边界。

因此必须同时维护：

- **项目文档**：沉淀当前事实与约定
- **repo 内 skill**：指导后续 AI / 开发者如何修改这条链路

本文档负责前者。
