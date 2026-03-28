# Review 执行与结果回传

## 1. 这部分包含哪些链路

这份文档覆盖 4 条主链路：

1. 任务执行触发
2. AI review 执行
3. GitLab 评论发布
4. 钉钉通知回传

## 2. 执行触发链路

核心文件：

- `backend/src/index.ts`
- `backend/src/worker-runner.ts`

当前同一个任务有两种触发方式：

1. 即时触发：创建任务后立刻 `runTaskNow(taskId)`
2. 轮询兜底：`startWorkerRunner()` 每 30 秒查 `listQueued()`

### 2.1 触发分支

- 即时触发成功：任务立即进入 `running`
- 即时触发失败：保留 `queued`，等待轮询兜底
- 任务已不再是 `queued`：`runQueuedTaskById()` 直接返回 `false`
- `locallyActiveTaskIds` 已包含该任务：防止同进程重复执行

## 3. worker 内部状态流转

无论是即时执行还是轮询执行，实际状态机都一样：

1. `queued`
2. `running`
3. `success` 或 `failed`

每次状态变更都会写入审计事件：

- `task.created`
- `task.status_changed`

## 4. AI review 执行链路

核心文件：

- `backend/src/review/worker.ts`
- `backend/src/review/buildPrompt.ts`
- `backend/src/review/runChecks.ts`

主流程：

1. `getMergeRequest(projectPath, iid)`
2. `getMergeRequestChanges(projectPath, iid)`
3. 如果 diff 为空，返回空结果
4. 运行 checks
5. `buildPrompt(mr, changes)`
6. 调 OpenRouter
7. 解析 JSON
8. 必要时调用 repair
9. 归一化结果为 `ReviewResult`

### 4.1 checks 分支

- 传入 `_checksOverride`
  - 用于测试或覆盖执行结果
- `repoPath` 为空
  - `lint/typecheck/unit` 统一记为 `skip`
- `repoPath` 非空
  - 运行 `runChecks()`

### 4.2 OpenRouter 分支

- 网络失败：如果是 `fetch failed`，最多重试 3 次
- HTTP 429/500/502/503/504：最多重试 3 次
- 非重试状态码：直接失败

### 4.3 JSON 解析分支

- 标准 JSON：直接解析
- markdown code fence：先去 fence 再解析
- 夹杂无关文本：提取第一个 JSON object
- JSON5 可容忍：走 `parseJSON5()`
- 仍失败：调用 OpenRouter repair
- repair 最多 2 次，仍失败则任务失败

## 5. GitLab 评论发布链路

核心文件：

- `backend/src/review/publishFindings.ts`
- `backend/src/gitlab/client.ts`

当前只发布高优先级 findings：

- `blocking`
- `important`

流程：

1. 遍历高优先级 findings
2. line comment 尝试走 `postMergeRequestDiffNote()`
3. 发不出去则回退 overview finding
4. 汇总 fallback 原因
5. 再发一条 overview note，总结整次评论结果

### 5.1 评论发布分支

- `GITLAB_COMMENT_MODE=off`
  - 完全不回写 GitLab
- `GITLAB_COMMENT_MODE=on`
  - 发 line comments
  - 发 overview note

### 5.2 行评论回退分支

回退原因可能包括：

- `cross-file`
- `summary-only`
- `missing-line`
- `invalid-location`

其中运行时最常见的是 `invalid-location`，来自行号无法定位到 diff。

## 6. 钉钉通知回传链路

核心文件：

- `backend/src/notifications/notifier.ts`

发送顺序：

1. 优先 `sessionWebhook`
2. webhook 不可用或失败，退到 DingTalk OpenAPI
3. 若没有当前会话，尝试默认会话或默认发送目标

### 6.1 通知分支

- `sessionWebhook` 未过期
  - 走当前会话 webhook
- webhook 失败
  - 记录 warning，自动 fallback
- OpenAPI 所需 appKey / appSecret 缺失
  - fallback 也失败，只记日志

### 6.2 消息内容

成功消息至少包含：

- task id
- 摘要
- 评论发布统计
- 阻断问题数量
- checks 结果

失败消息包含：

- task id
- 失败原因

## 7. 当前问题与优化建议

1. `startWorkerRunner()` 与 `runQueuedTaskById()` 基本复制了一套执行逻辑，应该抽成一个统一 `executeTask(task)`。
2. worker 当前既处理状态流转，也拼回复文案，也触发 GitLab 评论，职责偏多。
3. `repoPath` 长期传空，说明本地 checks 链路还没有真正串进生产主链路，可以明确关闭、补齐或改造成可插拔步骤。
4. notifier 当前内部吞掉发送错误，仅记日志；如果后续需要更强可观测性，应该把通知失败也写审计事件。
