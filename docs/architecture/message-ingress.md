# OpenClaw Message Ingress

- 状态：Active
- 类型：长期维护文档
- 最近更新：2026-03-20
- 关联主文档：`docs/architecture/technical-architecture.md`

---

## 1. 模块定位

消息入口层负责把 OpenClaw 转发过来的消息请求转换成内部 review 任务输入。

当前相关代码：

- `backend/src/routes.ts`
- `backend/src/handler.ts`
- `backend/src/dingtalk/parseCommand.ts`
- `backend/src/notifications/senderContext.ts`

---

## 2. 当前 HTTP 入口

入口路由：

- `POST /message`

当前会用到的请求字段：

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

响应结构：

```ts
interface MessageResponseBody {
  replyText: string
  taskId?: string
}
```

---

## 3. 当前识别协议

当前实现不是命令词协议，而是 URL-first 协议：

- 文本中必须包含且仅包含一个 URL
- URL host 必须是 `git-web.shulex-tech.com`
- URL path 必须匹配 GitLab MR 格式
- 满足条件后，直接触发一次 review

支持示例：

```text
https://git-web.shulex-tech.com/group/repo/-/merge_requests/123
帮我看下 https://git-web.shulex-tech.com/group/repo/-/merge_requests/123
@bot review 一下这个 https://git-web.shulex-tech.com/group/repo/-/merge_requests/123
```

不支持：

- 没有 URL 的消息
- 一条消息多个 URL
- 非 MR 链接
- 非 `git-web.shulex-tech.com` 域名链接
- `status` 文本命令

---

## 4. senderContext 映射

当前内部模型：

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

映射规则：

- `staffId <- senderStaffId ?? senderId`
- `dingtalkId <- senderDingtalkId`
- `nick <- senderNick`
- `conversationId <- conversationId`
- `sessionWebhook <- sessionWebhook`
- `sessionWebhookExpiredAt <- sessionWebhookExpiredAt`

用途：

- `conversationId` 用于确定群会话回复目标
- `staffId` / `dingtalkId` 用于补充提及信息
- `sessionWebhook` 优先用于当前会话回消息

---

## 5. 当前职责边界

消息入口层负责：

- 接收 HTTP 请求
- 提取文本与发送者上下文
- 调用 `handleMessage()`
- 返回同步确认文案

消息入口层不负责：

- OpenRouter 调用
- 任务轮询执行
- GitLab 评论发布
- 数据库存储实现细节
