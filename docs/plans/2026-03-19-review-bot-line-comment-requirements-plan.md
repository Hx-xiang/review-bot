# Review Bot Line Comment Requirements Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** 让 review-bot 明确执行“能准就挂行，不能准就总评”的评论发布策略，并把这个策略固化到 AI 输出契约、GitLab 发布逻辑、通知摘要和测试里。

**Architecture:** 现有代码已经具备结构化 findings、GitLab diff note 发布和 overview 汇总的基础能力；本次工作不是从零开始，而是把“评论挂行”的产品规则补齐并收口。核心做法是：AI 输出同时支持 `line-comment` 与 `overview-comment` 两类 finding，服务端只对可验证定位的 `line-comment` 尝试挂行；无法定位、跨文件、总结性意见统一落到 overview，并记录 fallback reason/statistics，保证“不漏评论、不挂错行”。

**Tech Stack:** TypeScript, Vitest, Fastify, GitLab Merge Request Discussions API, review-bot backend

---

### Task 1: 固化 findings 契约，区分挂行评论与总评评论

**Files:**
- Modify: `backend/src/review/types.ts`
- Modify: `backend/src/review/buildPrompt.ts`
- Modify: `backend/src/review/worker.ts`
- Modify: `backend/tests/review.worker.spec.ts`
- Test: `backend/tests/review.worker.spec.ts`

**Step 1: Write the failing test**

在 `backend/tests/review.worker.spec.ts` 里新增/改造断言，要求 worker 支持两类 finding：

```ts
expect(result.findings).toEqual([
  expect.objectContaining({
    kind: 'line-comment',
    file: 'src/auth.ts',
    newLine: 1,
    confidence: 'high',
  }),
  expect.objectContaining({
    kind: 'overview-comment',
    summary: expect.any(String),
    fallbackReason: 'cross-file',
  }),
])
```

并要求以下规则生效：
- `line-comment` 必须带 `file`，且至少带 `newLine` / `oldLine` 之一
- `overview-comment` 不要求行号
- 低质量定位数据不能被错误地归一化成 `line-comment`

**Step 2: Run test to verify it fails**

Run: `cd /Users/hexiang/Desktop/openclaw-review/backend && pnpm vitest run tests/review.worker.spec.ts`
Expected: FAIL，当前 `ReviewFinding` 只支持 `kind: 'line-comment'`，没有 `overview-comment` / `confidence` / `fallbackReason` 字段。

**Step 3: Write minimal implementation**

在 `backend/src/review/types.ts` 中把 finding 类型扩展成显式联合类型，例如：

```ts
export type FindingConfidence = 'high' | 'medium' | 'low'
export type OverviewFallbackReason =
  | 'cross-file'
  | 'summary-only'
  | 'missing-line'
  | 'invalid-location'

export type ReviewFinding =
  | {
      severity: 'blocking' | 'important' | 'info'
      kind: 'line-comment'
      summary: string
      body: string
      file: string
      newLine?: number
      oldLine?: number
      confidence: FindingConfidence
    }
  | {
      severity: 'blocking' | 'important' | 'info'
      kind: 'overview-comment'
      summary: string
      body: string
      confidence: FindingConfidence
      fallbackReason: OverviewFallbackReason
      file?: string
    }
```

在 `backend/src/review/buildPrompt.ts` 里把模型输出要求改清楚：
- **能精确定位到当前 MR diff 的意见** → `line-comment`
- **跨文件/总结性/无法稳定定位的意见** → `overview-comment`
- 明确写出：**禁止为了挂行而猜行号**

在 `backend/src/review/worker.ts` 中：
- 增加 `normalizeLineComment(...)`
- 增加 `normalizeOverviewComment(...)`
- 对不满足 `line-comment` 契约的数据直接丢弃或改判为 `overview-comment`

**Step 4: Run test to verify it passes**

Run: `cd /Users/hexiang/Desktop/openclaw-review/backend && pnpm vitest run tests/review.worker.spec.ts`
Expected: PASS

**Step 5: Commit**

```bash
git add backend/src/review/types.ts backend/src/review/buildPrompt.ts backend/src/review/worker.ts backend/tests/review.worker.spec.ts
git commit -m "feat: formalize line-comment and overview-comment findings"
```

### Task 2: 收紧 GitLab diff 定位校验，禁止错挂

**Files:**
- Modify: `backend/src/gitlab/types.ts`
- Modify: `backend/src/gitlab/client.ts`
- Modify: `backend/tests/gitlab.client.spec.ts`
- Test: `backend/tests/gitlab.client.spec.ts`

**Step 1: Write the failing test**

在 `backend/tests/gitlab.client.spec.ts` 补 3 类断言：

1. **正常挂行**：文件与 `newLine`/`oldLine` 都能在当前 diff 中命中 → 正常发 discussion
2. **跨文件/缺失定位**：缺少行号或文件不在 MR diff 内 → 明确抛出 validation error
3. **重命名/删除场景**：`old_path` / `new_path` 不同时，依然按正确 side 校验

示例：

```ts
await expect(client.postMergeRequestDiffNote(projectPath, 42, {
  body: 'Cross-file issue',
  file: 'src/unknown.ts',
})).rejects.toThrow('requires a valid diff location')
```

**Step 2: Run test to verify it fails**

Run: `cd /Users/hexiang/Desktop/openclaw-review/backend && pnpm vitest run tests/gitlab.client.spec.ts`
Expected: FAIL，当前 client 只做最小行号扫描，没有显式区分“缺失定位”和“定位无效”，也没有覆盖 rename/delete 细节。

**Step 3: Write minimal implementation**

在 `backend/src/gitlab/types.ts` 为 `DiffNoteInput` 增加更明确的约束注释；如有必要，引入辅助类型：

```ts
export interface DiffNoteInput {
  body: string
  file: string
  newLine?: number
  oldLine?: number
}
```

在 `backend/src/gitlab/client.ts` 中：
- 将 `postMergeRequestDiffNote(...)` 的校验拆成私有方法：
  - `findMatchingChange(...)`
  - `assertHasUsableLine(...)`
  - `assertLineExistsInDiff(...)`
- 对以下情况给出不同错误信息：
  - 缺少 `newLine` / `oldLine`
  - 文件不在本次 MR diff
  - 行号不在本次 diff hunk
- 为 rename/delete 场景保留 `old_path`/`new_path` 的正确 position 组装

**Step 4: Run test to verify it passes**

Run: `cd /Users/hexiang/Desktop/openclaw-review/backend && pnpm vitest run tests/gitlab.client.spec.ts`
Expected: PASS

**Step 5: Commit**

```bash
git add backend/src/gitlab/types.ts backend/src/gitlab/client.ts backend/tests/gitlab.client.spec.ts
git commit -m "feat: harden gitlab diff location validation"
```

### Task 3: 让发布器只挂可验证评论，其他一律回退 overview

**Files:**
- Modify: `backend/src/review/publishFindings.ts`
- Modify: `backend/src/worker-runner.ts`
- Modify: `backend/tests/worker-runner.gitlab-comment.spec.ts`
- Modify: `backend/tests/worker-runner.failure.spec.ts`
- Test: `backend/tests/worker-runner.gitlab-comment.spec.ts`
- Test: `backend/tests/worker-runner.failure.spec.ts`

**Step 1: Write the failing test**

为 runner/publisher 增加断言，明确以下行为：
- 只有 `kind === 'line-comment'` 才尝试 `postMergeRequestDiffNote`
- `overview-comment` 永远不尝试挂行
- `line-comment` 一旦定位失败，就自动进入 overview fallback
- overview 中要统计：挂行成功数 / fallback 数 / fallback reason 分布

示例：

```ts
expect(client.postMergeRequestDiffNote).toHaveBeenCalledTimes(2)
expect(client.postMergeRequestNote).toHaveBeenCalledWith(
  'group/repo',
  12,
  expect.stringContaining('已挂行 2 条 / 回退 2 条'),
)
expect(client.postMergeRequestNote).toHaveBeenCalledWith(
  'group/repo',
  12,
  expect.stringContaining('cross-file: 1'),
)
```

**Step 2: Run test to verify it fails**

Run: `cd /Users/hexiang/Desktop/openclaw-review/backend && pnpm vitest run tests/worker-runner.gitlab-comment.spec.ts tests/worker-runner.failure.spec.ts`
Expected: FAIL，当前逻辑默认筛 severity，不区分 `overview-comment`，overview 统计也没有 fallback reason 分布。

**Step 3: Write minimal implementation**

在 `backend/src/review/publishFindings.ts` 中：
- 先筛选 `severity in ['blocking', 'important']`
- 再按 `kind` 分流：
  - `line-comment` → 尝试挂行
  - `overview-comment` → 直接进 fallback 列表
- 返回更完整的统计结果，例如：

```ts
export interface PublishFindingsResult {
  postedLineComments: number
  fallbackFindings: ReviewFinding[]
  fallbackReasons: Record<string, number>
}
```

在 `backend/src/worker-runner.ts` 中：
- 更新 `buildOverviewNote(...)`
- 把 fallback reason 统计输出到 overview
- `sendReply(...)` 里的完成摘要继续保持简洁，但保留“已挂行 X / 回退 Y”数字

**Step 4: Run test to verify it passes**

Run: `cd /Users/hexiang/Desktop/openclaw-review/backend && pnpm vitest run tests/worker-runner.gitlab-comment.spec.ts tests/worker-runner.failure.spec.ts`
Expected: PASS

**Step 5: Commit**

```bash
git add backend/src/review/publishFindings.ts backend/src/worker-runner.ts backend/tests/worker-runner.gitlab-comment.spec.ts backend/tests/worker-runner.failure.spec.ts
git commit -m "feat: publish only precise line comments and fallback the rest"
```

### Task 4: 让通知与 overview 清楚表达“挂行不是强制，准确优先”

**Files:**
- Modify: `backend/src/notifications/formatReviewMessage.ts`
- Modify: `backend/tests/notifications.spec.ts`
- Test: `backend/tests/notifications.spec.ts`

**Step 1: Write the failing test**

补充通知断言，要求完成消息能读出：
- 已挂行数
- 已回退数
- 如果有回退，给出一句固定解释，例如：

```md
**评论发布**
- 已挂行 2 条
- 已回退 2 条
- 回退原因：跨文件/总结性/定位无效的意见不会强制挂行
```

**Step 2: Run test to verify it fails**

Run: `cd /Users/hexiang/Desktop/openclaw-review/backend && pnpm vitest run tests/notifications.spec.ts`
Expected: FAIL，当前通知只展示数字，没有把产品规则讲清楚。

**Step 3: Write minimal implementation**

在 `backend/src/notifications/formatReviewMessage.ts` 中：
- 继续解析 `评论发布: 已挂行 X 条 / 回退 Y 条`
- 当 `回退 > 0` 时补一行固定说明：

```ts
'- 回退原因：跨文件、总结性或无法稳定定位的意见不会强制挂行'
```

不要把 fallback 的完整明细塞进钉钉通知，避免消息过长；详细 fallback 留在 GitLab overview note。

**Step 4: Run test to verify it passes**

Run: `cd /Users/hexiang/Desktop/openclaw-review/backend && pnpm vitest run tests/notifications.spec.ts`
Expected: PASS

**Step 5: Commit**

```bash
git add backend/src/notifications/formatReviewMessage.ts backend/tests/notifications.spec.ts
git commit -m "feat: explain line comment fallback behavior in notifications"
```

### Task 5: 全量回归验证

**Files:**
- Modify: none (unless verification reveals regressions)
- Test: `backend/tests/review.worker.spec.ts`
- Test: `backend/tests/gitlab.client.spec.ts`
- Test: `backend/tests/worker-runner.gitlab-comment.spec.ts`
- Test: `backend/tests/worker-runner.failure.spec.ts`
- Test: `backend/tests/notifications.spec.ts`
- Test: `backend/tests/observability.spec.ts`

**Step 1: Run focused verification**

Run: `cd /Users/hexiang/Desktop/openclaw-review/backend && pnpm vitest run tests/review.worker.spec.ts tests/gitlab.client.spec.ts tests/worker-runner.gitlab-comment.spec.ts tests/worker-runner.failure.spec.ts tests/notifications.spec.ts tests/observability.spec.ts`
Expected: PASS

**Step 2: Run broader backend suite if needed**

Run: `cd /Users/hexiang/Desktop/openclaw-review/backend && pnpm vitest run`
Expected: PASS；若失败，先区分历史失败与本次回归。

**Step 3: Inspect git diff**

Run: `cd /Users/hexiang/Desktop/openclaw-review && git diff -- backend/src backend/tests docs/plans`
Expected: 只包含 findings 契约、diff 校验、publisher fallback、通知文案与本计划文档相关改动。

**Step 4: Commit**

```bash
git add backend/src backend/tests docs/plans/2026-03-19-review-bot-line-comment-requirements-plan.md
git commit -m "feat: harden review bot line comment requirements"
```