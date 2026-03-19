# Review Bot Message Formatting Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** 调整 review-bot 的两阶段消息体验：提交成功时先发固定“正在 review”提示，提交失败时返回友好错误；完成通知改为 Markdown 审查报告，成功时隐藏 taskId，失败时可按需返回。

**Architecture:** 保持“两条消息”策略不变，但显式区分提交阶段和完成阶段。提交阶段由 `/message` 入口同步返回固定 ack 或友好失败文本；完成阶段由 notifier 发送格式化后的 Markdown 审查报告。格式化逻辑集中在通知层，避免 worker/handler/routes 各自拼文案导致回归。

**Tech Stack:** TypeScript, Fastify, Vitest, review-bot backend

---

### Task 1: 锁定提交阶段的同步提示行为

**Files:**
- Modify: `backend/tests/http.direct-reply.mvp.spec.ts`
- Modify: `backend/tests/message-flow.spec.ts`
- Modify: `backend/tests/http.direct-reply.nonblocking.spec.ts`
- Modify: `backend/src/routes.ts`
- Test: `backend/tests/http.direct-reply.mvp.spec.ts`
- Test: `backend/tests/message-flow.spec.ts`
- Test: `backend/tests/http.direct-reply.nonblocking.spec.ts`

**Step 1: Write the failing test**

把会话型 review 提交场景的断言改为固定返回：

```ts
expect(res.json()).toEqual({
  replyText: '已收到，正在 review，请稍候。',
  taskId: expect.any(String),
})
```

并保持 `notify` 不发送开始通知。

**Step 2: Run test to verify it fails**

Run: `cd /Users/hexiang/Desktop/openclaw-review/backend && pnpm vitest run tests/http.direct-reply.mvp.spec.ts tests/message-flow.spec.ts tests/http.direct-reply.nonblocking.spec.ts`
Expected: FAIL，当前实现仍返回空 `replyText`。

**Step 3: Write minimal implementation**

在 `backend/src/routes.ts` 中把 `conversationId + taskId` 的同步返回从空字符串改为固定 ack：

```ts
if (senderContext?.conversationId && result.taskId) {
  return { replyText: '已收到，正在 review，请稍候。', taskId: result.taskId }
}
```

不要恢复旧的“我已收到该 MR，正在 review。\n链接：...”文案，也不要在这里拼 MR 链接。

**Step 4: Run test to verify it passes**

Run: `cd /Users/hexiang/Desktop/openclaw-review/backend && pnpm vitest run tests/http.direct-reply.mvp.spec.ts tests/message-flow.spec.ts tests/http.direct-reply.nonblocking.spec.ts`
Expected: PASS

**Step 5: Commit**

```bash
git add backend/src/routes.ts backend/tests/http.direct-reply.mvp.spec.ts backend/tests/message-flow.spec.ts backend/tests/http.direct-reply.nonblocking.spec.ts
git commit -m "fix: return explicit review ack for conversation submissions"
```

### Task 2: 锁定提交失败时的友好错误文案

**Files:**
- Modify: `backend/tests/handler.spec.ts`
- Modify: `backend/tests/handler.mvp.spec.ts`
- Modify: `backend/src/handler.ts`
- Test: `backend/tests/handler.spec.ts`
- Test: `backend/tests/handler.mvp.spec.ts`

**Step 1: Write the failing test**

为以下场景补/改断言：
- GitLab 权限问题 → 友好提示，无内部服务细节
- GitLab 404 / 资源不存在 → 友好提示
- 兜底失败 → `review 提交失败，请稍后重试。`

兜底断言示例：

```ts
expect(result.replyText).toBe('review 提交失败，请稍后重试。')
```

**Step 2: Run test to verify it fails**

Run: `cd /Users/hexiang/Desktop/openclaw-review/backend && pnpm vitest run tests/handler.spec.ts tests/handler.mvp.spec.ts`
Expected: FAIL，当前兜底文案仍是“这次处理没有成功，请稍后重试。”或其他旧文案。

**Step 3: Write minimal implementation**

在 `backend/src/handler.ts`：
- 保留 parse/GitLab 权限/404 的友好外部文案
- 将兜底失败文案统一改为：

```ts
const REVIEW_RETRY_LATER = 'review 提交失败，请稍后重试。'
```

不要在同步失败提示中暴露内部服务名、Webhook、worker、OpenClaw、端口等信息。

**Step 4: Run test to verify it passes**

Run: `cd /Users/hexiang/Desktop/openclaw-review/backend && pnpm vitest run tests/handler.spec.ts tests/handler.mvp.spec.ts`
Expected: PASS

**Step 5: Commit**

```bash
git add backend/src/handler.ts backend/tests/handler.spec.ts backend/tests/handler.mvp.spec.ts
git commit -m "fix: use friendly review submission failure messages"
```

### Task 3: 锁定完成通知的 Markdown 审查报告格式

**Files:**
- Modify: `backend/tests/notifications.spec.ts`
- Modify: `backend/tests/observability.spec.ts`
- Modify: `backend/src/notifications/notifier.ts`
- Create or Modify: `backend/src/notifications/formatReviewMessage.ts`
- Test: `backend/tests/notifications.spec.ts`
- Test: `backend/tests/observability.spec.ts`

**Step 1: Write the failing test**

为成功完成通知增加格式化断言，目标结构：

```md
# Review 完成

**摘要**
...

**阻断问题（3）**
- ...
- ...
- ...

**检查结果**
- lint: skip
- typecheck: skip
- unit: skip
```

要求：
- 成功消息中不出现 `task:` / `taskId`
- 仍保留失败场景的可排查能力
- webhook 模式与 fallback 模式都发送同样的格式化正文

**Step 2: Run test to verify it fails**

Run: `cd /Users/hexiang/Desktop/openclaw-review/backend && pnpm vitest run tests/notifications.spec.ts tests/observability.spec.ts`
Expected: FAIL，当前消息仍是扁平纯文本并带 `task:`。

**Step 3: Write minimal implementation**

新增一个集中格式化函数，例如：

```ts
export function formatReviewNotification(message: string): string {
  // 识别 "Review 完成 (task: xxx) 摘要: ... 阻断问题: N 个 检查: ..."
  // 解析为 Markdown 审查报告
  // 成功时移除 task 信息
  // 失败时保留更友好的失败输出
}
```

在 `backend/src/notifications/notifier.ts` 中：
- 发送前统一调用该格式化函数
- `extractTaskId()` 仅用于内部日志，不把 task 信息塞回用户可见消息
- webhook `markdown.text` 与 fallback `--message` 都使用格式化后的内容

**Step 4: Run test to verify it passes**

Run: `cd /Users/hexiang/Desktop/openclaw-review/backend && pnpm vitest run tests/notifications.spec.ts tests/observability.spec.ts`
Expected: PASS

**Step 5: Commit**

```bash
git add backend/src/notifications/notifier.ts backend/src/notifications/formatReviewMessage.ts backend/tests/notifications.spec.ts backend/tests/observability.spec.ts
git commit -m "feat: format review completion messages as markdown reports"
```

### Task 4: 全量回归验证

**Files:**
- Modify: none (unless verification reveals regressions)
- Test: `backend/tests/http.direct-reply.mvp.spec.ts`
- Test: `backend/tests/message-flow.spec.ts`
- Test: `backend/tests/http.direct-reply.nonblocking.spec.ts`
- Test: `backend/tests/handler.spec.ts`
- Test: `backend/tests/handler.mvp.spec.ts`
- Test: `backend/tests/notifications.spec.ts`
- Test: `backend/tests/observability.spec.ts`

**Step 1: Run focused verification**

Run: `cd /Users/hexiang/Desktop/openclaw-review/backend && pnpm vitest run tests/http.direct-reply.mvp.spec.ts tests/message-flow.spec.ts tests/http.direct-reply.nonblocking.spec.ts tests/handler.spec.ts tests/handler.mvp.spec.ts tests/notifications.spec.ts tests/observability.spec.ts`
Expected: PASS

**Step 2: Run broader backend suite if needed**

Run: `cd /Users/hexiang/Desktop/openclaw-review/backend && pnpm vitest run`
Expected: PASS，若有失败，先确认是否是历史债务还是本次引入。

**Step 3: Inspect git diff**

Run: `cd /Users/hexiang/Desktop/openclaw-review && git diff -- backend/src backend/tests`
Expected: 只包含本次消息行为与格式化相关改动。

**Step 4: Commit**

```bash
git add backend/src backend/tests docs/plans/2026-03-19-review-bot-message-formatting.md
git commit -m "feat: improve review bot submission and completion messages"
```
