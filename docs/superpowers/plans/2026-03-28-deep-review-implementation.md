# Deep Review Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a first-version `deep review + MR link` flow that snapshots MR metadata, runs Claude Code in a temporary workspace, validates fixed JSON output, and publishes overview results without regressing the existing review flow.

**Architecture:** Extend the existing worker/task model instead of adding a parallel orchestration system. Deep review will be a new task type with snapshot fields persisted at intake, a dedicated engine for workspace + Claude execution, and a publisher that writes overview comments and DingTalk summaries. The first version intentionally avoids Redis locks, inline comments, and dynamic admin controls.

**Tech Stack:** Node.js, TypeScript, Drizzle/MySQL, Vitest, GitLab API, Claude Code CLI

---

## File Structure

- Modify: `backend/src/intake/command.ts`
  Parse `deep review` alongside existing `review`
- Modify: `backend/src/intake/messageService.ts`
  Create deep review tasks with snapshot metadata
- Modify: `backend/src/store/schema.ts`
  Persist task type, snapshot fields, review/publish state, failures
- Modify: `backend/src/store/types.ts`
  Expose deep review task and result types at repository boundary
- Modify: `backend/src/store/memory.ts`
  Keep in-memory repo behavior aligned with new task fields for unit tests
- Modify: `backend/src/store/drizzle.ts`
  Persist and hydrate deep review task fields
- Modify: `backend/src/config.ts`
  Add deep review workspace root and timeout config
- Modify: `backend/src/bootstrap.ts`
  Wire deep review dependencies
- Create: `backend/src/deep-review/types.ts`
  Shared domain types for context, results, errors
- Create: `backend/src/deep-review/schema.ts`
  Result validation schema
- Create: `backend/src/deep-review/context.ts`
  Build Claude-facing structured context
- Create: `backend/src/deep-review/workspace.ts`
  Temporary workspace lifecycle and git execution
- Create: `backend/src/deep-review/claudeAdapter.ts`
  CLI execution, JSON parsing, error mapping
- Create: `backend/src/deep-review/publisher.ts`
  GitLab overview comment + DingTalk summary publication
- Create: `backend/src/deep-review/engine.ts`
  End-to-end orchestration for one deep review task
- Modify: `backend/src/gitlab/client.ts`
  Expose MR change data used by snapshot/context logic
- Modify: `backend/src/worker-runner.ts`
  Dispatch deep review tasks to the deep review engine
- Modify: `backend/src/notifications/formatReviewMessage.ts`
  Render deep review completion/failure messages
- Modify: `backend/tests/intake.command.spec.ts`
- Modify: `backend/tests/intake.messageService.spec.ts`
- Modify: `backend/tests/taskRepo.spec.ts`
- Modify: `backend/tests/gitlab.client.spec.ts`
- Modify: `backend/tests/worker-runner.failure.spec.ts`
- Create: `backend/tests/deep-review.context.spec.ts`
- Create: `backend/tests/deep-review.workspace.spec.ts`
- Create: `backend/tests/deep-review.claudeAdapter.spec.ts`
- Create: `backend/tests/deep-review.publisher.spec.ts`
- Create: `backend/tests/deep-review.engine.spec.ts`

### Task 1: Extend intake parsing and task persistence for deep review

**Files:**
- Modify: `backend/src/intake/command.ts`
- Modify: `backend/src/intake/messageService.ts`
- Modify: `backend/src/store/schema.ts`
- Modify: `backend/src/store/types.ts`
- Modify: `backend/src/store/memory.ts`
- Modify: `backend/src/store/drizzle.ts`
- Modify: `backend/tests/intake.command.spec.ts`
- Modify: `backend/tests/intake.messageService.spec.ts`
- Modify: `backend/tests/taskRepo.spec.ts`

- [ ] **Step 1: Write failing tests for deep review command parsing**

```ts
it('accepts deep review <mr-url>', () => {
  expect(parseReviewCommand(
    'deep review https://git-web.shulex-tech.com/group/repo/-/merge_requests/123',
    ['git-web.shulex-tech.com'],
  )).toEqual({
    action: 'deep_review',
    mrUrl: 'https://git-web.shulex-tech.com/group/repo/-/merge_requests/123',
  })
})
```

- [ ] **Step 2: Run the command test to verify RED**

Run: `cd backend && npm test -- intake.command.spec.ts`
Expected: FAIL with `unsupported command`

- [ ] **Step 3: Write failing tests for deep review task snapshots**

```ts
it('creates deep review tasks with snapshot metadata', async () => {
  const result = await service.submit({
    text: 'deep review https://git-web.shulex-tech.com/group/repo/-/merge_requests/1',
  })

  const task = await repositories.taskRepo.getTask(result.taskId!)
  expect(task).toEqual(expect.objectContaining({
    taskType: 'deep_review',
    sourceBranch: 'feature/foo',
    targetBranch: 'main',
    headSha: 'abc123',
    baseSha: 'base123',
    mergeBaseSha: 'start123',
  }))
})
```

- [ ] **Step 4: Run the intake and repository tests to verify RED**

Run: `cd backend && npm test -- intake.messageService.spec.ts taskRepo.spec.ts`
Expected: FAIL with missing deep review fields

- [ ] **Step 5: Implement minimal parsing and persistence**

```ts
type ParsedReviewCommand =
  | { action: 'review'; mrUrl: string }
  | { action: 'deep_review'; mrUrl: string }
```

```ts
if (cmd.action === 'deep_review') {
  const mr = await client.getMergeRequest(projectPath, iid)
  const changes = await client.getMergeRequestChangesWithDiffRefs(projectPath, iid)

  task = await repo.createTask({
    mrUrl: cmd.mrUrl,
    key: `deep:${projectPath}:${iid}:${mr.sha}`,
    taskType: 'deep_review',
    projectPath,
    mrIid: iid,
    headSha: mr.sha,
    sourceBranch: mr.source_branch,
    targetBranch: mr.target_branch,
    baseSha: changes.diff_refs.base_sha,
    mergeBaseSha: changes.diff_refs.start_sha,
    senderContext,
  })
}
```

- [ ] **Step 6: Run the focused tests to verify GREEN**

Run: `cd backend && npm test -- intake.command.spec.ts intake.messageService.spec.ts taskRepo.spec.ts`
Expected: PASS

- [ ] **Step 7: Commit**

```bash
git add backend/src/intake/command.ts backend/src/intake/messageService.ts backend/src/store/schema.ts backend/src/store/types.ts backend/src/store/memory.ts backend/src/store/drizzle.ts backend/tests/intake.command.spec.ts backend/tests/intake.messageService.spec.ts backend/tests/taskRepo.spec.ts
git commit -m "feat: add deep review task snapshots"
```

### Task 2: Build deep review context and temporary workspace support

**Files:**
- Create: `backend/src/deep-review/types.ts`
- Create: `backend/src/deep-review/context.ts`
- Create: `backend/src/deep-review/workspace.ts`
- Modify: `backend/src/config.ts`
- Modify: `backend/src/gitlab/client.ts`
- Create: `backend/tests/deep-review.context.spec.ts`
- Create: `backend/tests/deep-review.workspace.spec.ts`
- Modify: `backend/tests/gitlab.client.spec.ts`

- [ ] **Step 1: Write failing tests for context generation**

```ts
it('builds context from a deep review task snapshot and MR changes', async () => {
  const context = await buildDeepReviewContext(task, '/tmp/workspace', gitlab)
  expect(context.changedFiles).toEqual(['src/foo.ts'])
  expect(context.headSha).toBe('abc123')
})
```

- [ ] **Step 2: Write failing tests for workspace command flow**

```ts
it('clones, fetches, checks out detached head, and cleans up the workspace', async () => {
  await workspace.prepare({ taskId: 'task-1', repoUrl: 'git@example.com:group/repo.git', headSha: 'abc123' })
  expect(execGit).toHaveBeenCalledWith(['clone', '--no-checkout', 'git@example.com:group/repo.git', expect.any(String)])
})
```

- [ ] **Step 3: Run context/workspace tests to verify RED**

Run: `cd backend && npm test -- deep-review.context.spec.ts deep-review.workspace.spec.ts gitlab.client.spec.ts`
Expected: FAIL with missing modules

- [ ] **Step 4: Implement minimal context builder and workspace manager**

```ts
export async function buildDeepReviewContext(task, workspacePath, client) {
  const changes = await client.getMergeRequestChanges(task.projectPath, task.mrIid)
  return {
    prUrl: task.mrUrl,
    projectPath: task.projectPath,
    mrIid: task.mrIid,
    sourceBranch: task.sourceBranch,
    targetBranch: task.targetBranch,
    baseSha: task.baseSha,
    headSha: task.headSha,
    mergeBaseSha: task.mergeBaseSha,
    changedFiles: changes.map((item) => item.new_path || item.old_path),
    workspacePath,
    allowedCommands: READ_ONLY_COMMANDS,
  }
}
```

- [ ] **Step 5: Run the focused tests to verify GREEN**

Run: `cd backend && npm test -- deep-review.context.spec.ts deep-review.workspace.spec.ts gitlab.client.spec.ts`
Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add backend/src/deep-review/types.ts backend/src/deep-review/context.ts backend/src/deep-review/workspace.ts backend/src/config.ts backend/src/gitlab/client.ts backend/tests/deep-review.context.spec.ts backend/tests/deep-review.workspace.spec.ts backend/tests/gitlab.client.spec.ts
git commit -m "feat: add deep review workspace preparation"
```

### Task 3: Implement Claude adapter and result schema

**Files:**
- Create: `backend/src/deep-review/schema.ts`
- Create: `backend/src/deep-review/claudeAdapter.ts`
- Create: `backend/tests/deep-review.claudeAdapter.spec.ts`

- [ ] **Step 1: Write failing tests for valid JSON, invalid JSON, schema errors, and timeouts**

```ts
it('maps invalid json output to claude_invalid_json', async () => {
  await expect(adapter.run(context)).rejects.toMatchObject({ code: 'claude_invalid_json' })
})
```

- [ ] **Step 2: Run the adapter tests to verify RED**

Run: `cd backend && npm test -- deep-review.claudeAdapter.spec.ts`
Expected: FAIL with missing adapter/schema

- [ ] **Step 3: Implement minimal schema validation and process execution**

```ts
const parsed = JSON.parse(stdout)
const result = deepReviewSchema.parse(parsed)
return result
```

- [ ] **Step 4: Run the adapter tests to verify GREEN**

Run: `cd backend && npm test -- deep-review.claudeAdapter.spec.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add backend/src/deep-review/schema.ts backend/src/deep-review/claudeAdapter.ts backend/tests/deep-review.claudeAdapter.spec.ts
git commit -m "feat: add deep review claude adapter"
```

### Task 4: Implement publishing and worker orchestration

**Files:**
- Create: `backend/src/deep-review/publisher.ts`
- Create: `backend/src/deep-review/engine.ts`
- Modify: `backend/src/worker-runner.ts`
- Modify: `backend/src/bootstrap.ts`
- Modify: `backend/src/notifications/formatReviewMessage.ts`
- Create: `backend/tests/deep-review.publisher.spec.ts`
- Create: `backend/tests/deep-review.engine.spec.ts`
- Modify: `backend/tests/worker-runner.failure.spec.ts`
- Modify: `backend/tests/notifications.spec.ts`

- [ ] **Step 1: Write failing tests for publisher success, partial publish failure, and worker dispatch**

```ts
it('routes deep review tasks to the deep review engine', async () => {
  await runQueuedTaskById(deps, 'deep-task')
  expect(runDeepReview).toHaveBeenCalledWith(expect.objectContaining({ id: 'deep-task' }))
})
```

- [ ] **Step 2: Run the engine/publisher tests to verify RED**

Run: `cd backend && npm test -- deep-review.publisher.spec.ts deep-review.engine.spec.ts worker-runner.failure.spec.ts notifications.spec.ts`
Expected: FAIL with missing engine/publisher integration

- [ ] **Step 3: Implement minimal publisher and engine orchestration**

```ts
const reviewResult = await claudeAdapter.run(context)
await repo.updateDeepReviewState(task.id, { reviewStatus: 'success' })
const publishResult = await publisher.publish({ task, reviewResult })
await repo.updateDeepReviewState(task.id, { status: publishResult.ok ? 'success' : 'failed', publishStatus: publishResult.status })
```

- [ ] **Step 4: Run the focused tests to verify GREEN**

Run: `cd backend && npm test -- deep-review.publisher.spec.ts deep-review.engine.spec.ts worker-runner.failure.spec.ts notifications.spec.ts`
Expected: PASS

- [ ] **Step 5: Run broad verification**

Run: `cd backend && npm test && npm run typecheck`
Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add backend/src/deep-review/publisher.ts backend/src/deep-review/engine.ts backend/src/worker-runner.ts backend/src/bootstrap.ts backend/src/notifications/formatReviewMessage.ts backend/tests/deep-review.publisher.spec.ts backend/tests/deep-review.engine.spec.ts backend/tests/worker-runner.failure.spec.ts backend/tests/notifications.spec.ts
git commit -m "feat: orchestrate deep review execution"
```
