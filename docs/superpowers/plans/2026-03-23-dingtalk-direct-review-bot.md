# DingTalk Direct Review Bot Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a backend-owned DingTalk Stream entrypoint alongside the current OpenClaw adapter, then migrate production intake without breaking the existing task queue, GitLab writeback, and review worker flow.

**Architecture:** The backend becomes the only control plane for message intake, deduplication, task lifecycle, reply delivery, and provider fallback. Two entry adapters coexist during migration: the legacy `/message` OpenClaw adapter and a new DingTalk Stream adapter, both feeding the same intake service and worker pipeline. Review generation moves behind a provider interface where Claude runs first and Codex only runs on deterministic failure; prompts/skills only shape review output and never control system flow.

**Tech Stack:** Node.js, TypeScript, Fastify, DingTalk Stream SDK/client wrapper, Drizzle/MySQL, existing GitLab client, local Claude CLI, local Codex CLI, Vitest

---

## File Map

- Create: `backend/src/dingtalk/stream.ts`
  DingTalk Stream client bootstrap, inbound event normalization, ack handling.
- Create: `backend/src/dingtalk/types.ts`
  Shared inbound DingTalk message/event types.
- Create: `backend/src/intake/command.ts`
  Deterministic command parser for `review <mr-url>`.
- Create: `backend/src/intake/messageService.ts`
  Intake orchestration: dedupe, parse, submit task, fixed ack/failure reply mapping.
- Create: `backend/src/providers/types.ts`
  Unified provider request/response schema and deterministic failure contract.
- Create: `backend/src/providers/claude.provider.ts`
  Non-interactive Claude runner returning structured JSON.
- Create: `backend/src/providers/codex.provider.ts`
  Non-interactive Codex runner returning structured JSON.
- Create: `backend/src/providers/process.ts`
  Shared subprocess runner with timeout, stdout/stderr handling, JSON decoding.
- Create: `backend/src/review/orchestrator.ts`
  Claude-first, Codex-fallback orchestration and result validation.
- Create: `backend/src/review/schema.ts`
  Runtime validation for provider JSON output.
- Create: `backend/src/notifications/dingtalk.ts`
  Direct DingTalk text sending implementation for ack/final summary.
- Modify: `backend/src/config.ts`
  Add DingTalk Stream and local provider config.
- Modify: `backend/src/bootstrap.ts`
  Wire new DingTalk notifier, intake services, and provider/orchestrator services.
- Modify: `backend/src/index.ts`
  Start DingTalk Stream consumer alongside HTTP server and worker runner.
- Modify: `backend/src/handler.ts`
  Shrink or replace current OpenClaw-facing message intake with backend-owned command submission service.
- Modify: `backend/src/routes.ts`
  Keep `/message` as the legacy OpenClaw/testing adapter while new DingTalk direct intake uses a separate adapter and shared intake service.
- Modify: `backend/src/worker-runner.ts`
  Swap `runReview` direct OpenRouter call for orchestrator-based execution and fixed user-visible failure handling.
- Modify: `backend/src/review/worker.ts`
  Split GitLab diff collection from model invocation so orchestrator can reuse existing review assembly logic.
- Modify: `backend/src/notifications/notifier.ts`
  Remove OpenClaw dependency or keep only as legacy adapter.
- Modify: `backend/src/store/schema.ts`
  Add inbound message idempotency storage if current task key is insufficient.
- Modify: `backend/src/store/types.ts`
  Add message receipt repo types if needed.
- Modify: `backend/src/store/drizzle.ts`
  Persist/retrieve inbound message receipts for dedupe.
- Test: `backend/tests/dingtalk.stream.spec.ts`
- Test: `backend/tests/intake.command.spec.ts`
- Test: `backend/tests/intake.messageService.spec.ts`
- Test: `backend/tests/providers.process.spec.ts`
- Test: `backend/tests/review.orchestrator.spec.ts`
- Modify tests: `backend/tests/http.routes.spec.ts`, `backend/tests/message-flow.spec.ts`, `backend/tests/worker-runner*.spec.ts`, `backend/tests/observability.spec.ts`

### Task 1: Freeze The Intake Contract

**Files:**
- Create: `backend/tests/intake.command.spec.ts`
- Create: `backend/src/intake/command.ts`
- Modify: `backend/src/dingtalk/parseCommand.ts`

- [ ] **Step 1: Write failing tests for accepted and rejected command forms**

```ts
it('accepts only review <mr-url>', () => {
  expect(parseReviewCommand('review https://gitlab.example.com/group/repo/-/merge_requests/1'))
    .toEqual({ action: 'review', mrUrl: 'https://gitlab.example.com/group/repo/-/merge_requests/1' })
})

it('rejects url-only input', () => {
  expect(() => parseReviewCommand('https://gitlab.example.com/group/repo/-/merge_requests/1'))
    .toThrow(/unsupported command/i)
})
```

- [ ] **Step 2: Run the parser tests to confirm failure**
  Run: `cd backend && npm test -- intake.command.spec.ts`

- [ ] **Step 3: Implement a deterministic command parser**
  Requirements:
  - Only match `review <mr-url>`
  - Canonicalize `/diffs` suffix away
  - Reject multi-URL input
  - Reject unsupported GitLab hosts

- [ ] **Step 4: Run parser tests and existing parse tests**
  Run: `cd backend && npm test -- intake.command.spec.ts dingtalk.parse.spec.ts dingtalk.parse.mvp.spec.ts`

- [ ] **Step 5: Commit**

```bash
git add backend/src/intake/command.ts backend/src/dingtalk/parseCommand.ts backend/tests/intake.command.spec.ts backend/tests/dingtalk.parse.spec.ts backend/tests/dingtalk.parse.mvp.spec.ts
git commit -m "feat: tighten review command intake"
```

### Task 2: Add DingTalk Stream Entry

**Files:**
- Create: `backend/src/dingtalk/types.ts`
- Create: `backend/src/dingtalk/stream.ts`
- Modify: `backend/src/config.ts`
- Modify: `backend/src/index.ts`
- Test: `backend/tests/dingtalk.stream.spec.ts`

- [ ] **Step 1: Write failing tests for inbound message normalization**
  Cover:
  - group message with `@robot`
  - duplicate message id
  - unsupported message type ignored

- [ ] **Step 2: Run stream tests to verify failure**
  Run: `cd backend && npm test -- dingtalk.stream.spec.ts`

- [ ] **Step 3: Implement Stream bootstrap and event normalization**
  Requirements:
  - consume DingTalk Stream events
  - extract `messageId`, `text`, sender fields, conversation fields
  - hand normalized payload to intake service
  - ack DingTalk callback immediately
  - stay isolated from `/message` so old OpenClaw demos still work during migration

- [ ] **Step 4: Add config required for Stream mode**
  Add explicit envs for app key/secret and any stream-specific toggles.

- [ ] **Step 5: Start Stream client from `index.ts`**
  Keep HTTP server for admin/task APIs; production intake should no longer depend on `/message`.

- [ ] **Step 6: Run stream tests**
  Run: `cd backend && npm test -- dingtalk.stream.spec.ts`

- [ ] **Step 7: Commit**

```bash
git add backend/src/dingtalk/types.ts backend/src/dingtalk/stream.ts backend/src/config.ts backend/src/index.ts backend/tests/dingtalk.stream.spec.ts
git commit -m "feat: add dingtalk stream intake"
```

### Task 3: Move Intake Control Into Backend Service

**Files:**
- Create: `backend/src/intake/messageService.ts`
- Modify: `backend/src/handler.ts`
- Modify: `backend/src/routes.ts`
- Modify: `backend/src/store/schema.ts`
- Modify: `backend/src/store/types.ts`
- Modify: `backend/src/store/drizzle.ts`
- Test: `backend/tests/intake.messageService.spec.ts`
- Modify: `backend/tests/http.routes.spec.ts`
- Modify: `backend/tests/message-flow.spec.ts`

- [ ] **Step 1: Write failing tests for message dedupe and fixed replies**
  Cover:
  - same DingTalk `messageId` only creates one task
  - accepted task returns fixed ack
  - invalid command returns fixed help text
  - repeated accepted message does not double-send summary later

- [ ] **Step 2: Run intake service tests to confirm failure**
  Run: `cd backend && npm test -- intake.messageService.spec.ts`

- [ ] **Step 3: Implement backend-owned intake service**
  Responsibilities:
  - deterministic parse
  - validate GitLab host and MR reachability
  - compute task key
  - record inbound message receipt
  - return one of: help, accepted, retry-later

- [ ] **Step 4: Keep `/message` as legacy adapter**
  It should call the same intake service as the new DingTalk direct adapter, but remain compatible for old demos and tests during migration.

- [ ] **Step 5: Run intake and route tests**
  Run: `cd backend && npm test -- intake.messageService.spec.ts http.routes.spec.ts message-flow.spec.ts`

- [ ] **Step 6: Commit**

```bash
git add backend/src/intake/messageService.ts backend/src/handler.ts backend/src/routes.ts backend/src/store/schema.ts backend/src/store/types.ts backend/src/store/drizzle.ts backend/tests/intake.messageService.spec.ts backend/tests/http.routes.spec.ts backend/tests/message-flow.spec.ts
git commit -m "feat: move dingtalk intake control into backend"
```

### Task 4: Introduce Provider Protocol

**Files:**
- Create: `backend/src/providers/types.ts`
- Create: `backend/src/providers/process.ts`
- Create: `backend/src/review/schema.ts`
- Create: `backend/tests/providers.process.spec.ts`

- [ ] **Step 1: Write failing tests for subprocess success, timeout, invalid JSON, and non-zero exit**

- [ ] **Step 2: Run provider process tests to verify failure**
  Run: `cd backend && npm test -- providers.process.spec.ts`

- [ ] **Step 3: Implement shared subprocess runner**
  Requirements:
  - spawn a provider process with controlled env
  - hard timeout
  - capture stdout/stderr separately
  - parse stdout JSON only
  - classify deterministic failure reasons

- [ ] **Step 4: Add review schema validation**
  Reject provider output missing required summary/findings fields.

- [ ] **Step 5: Run provider tests**
  Run: `cd backend && npm test -- providers.process.spec.ts`

- [ ] **Step 6: Commit**

```bash
git add backend/src/providers/types.ts backend/src/providers/process.ts backend/src/review/schema.ts backend/tests/providers.process.spec.ts
git commit -m "feat: add local provider process protocol"
```

### Task 5: Add Claude And Codex Providers

**Files:**
- Create: `backend/src/providers/claude.provider.ts`
- Create: `backend/src/providers/codex.provider.ts`
- Modify: `backend/src/config.ts`
- Test: `backend/tests/review.orchestrator.spec.ts`

- [ ] **Step 1: Write failing tests for provider selection and fallback**
  Cover:
  - Claude success short-circuits Codex
  - Claude timeout falls back to Codex
  - Claude invalid JSON falls back to Codex
  - both fail returns deterministic failure

- [ ] **Step 2: Run orchestrator tests to verify failure**
  Run: `cd backend && npm test -- review.orchestrator.spec.ts`

- [ ] **Step 3: Implement Claude provider wrapper**
  Requirements:
  - non-interactive invocation
  - fixed prompt/skill entry
  - stdout JSON only

- [ ] **Step 4: Implement Codex provider wrapper**
  Requirements mirror Claude provider.

- [ ] **Step 5: Add provider config envs**
  Examples:
  - `CLAUDE_CMD`
  - `CODEX_CMD`
  - `PROVIDER_TIMEOUT_MS`

- [ ] **Step 6: Run orchestrator tests**
  Run: `cd backend && npm test -- review.orchestrator.spec.ts`

- [ ] **Step 7: Commit**

```bash
git add backend/src/providers/claude.provider.ts backend/src/providers/codex.provider.ts backend/src/config.ts backend/tests/review.orchestrator.spec.ts
git commit -m "feat: add local claude and codex providers"
```

### Task 6: Replace OpenRouter Review Execution With Orchestrator

**Files:**
- Create: `backend/src/review/orchestrator.ts`
- Modify: `backend/src/review/worker.ts`
- Modify: `backend/src/worker-runner.ts`
- Modify: `backend/tests/review.worker.spec.ts`
- Modify: `backend/tests/worker-runner.failure.spec.ts`
- Modify: `backend/tests/worker-runner.gitlab-comment.spec.ts`
- Modify: `backend/tests/observability.spec.ts`

- [ ] **Step 1: Write failing worker/orchestrator integration tests**
  Cover:
  - existing GitLab diff collection still works
  - orchestrator result feeds existing GitLab publishing
  - worker failure sends fixed failure text, not raw provider error

- [ ] **Step 2: Run targeted worker tests to confirm failure**
  Run: `cd backend && npm test -- review.worker.spec.ts worker-runner.failure.spec.ts worker-runner.gitlab-comment.spec.ts observability.spec.ts`

- [ ] **Step 3: Split review worker responsibilities**
  Refactor `runReview` into:
  - collect MR and changes
  - build provider input
  - call orchestrator
  - normalize final `ReviewResult`

- [ ] **Step 4: Update worker-runner to use orchestrator and fixed user-visible failure**
  Failure reply should be constant; detailed provider error goes only to logs/task detail.

- [ ] **Step 5: Run worker tests**
  Run: `cd backend && npm test -- review.worker.spec.ts worker-runner.failure.spec.ts worker-runner.gitlab-comment.spec.ts observability.spec.ts`

- [ ] **Step 6: Commit**

```bash
git add backend/src/review/orchestrator.ts backend/src/review/worker.ts backend/src/worker-runner.ts backend/tests/review.worker.spec.ts backend/tests/worker-runner.failure.spec.ts backend/tests/worker-runner.gitlab-comment.spec.ts backend/tests/observability.spec.ts
git commit -m "feat: orchestrate local review providers"
```

### Task 7: Replace OpenClaw Notifications With Direct DingTalk Replying

**Files:**
- Create: `backend/src/notifications/dingtalk.ts`
- Modify: `backend/src/notifications/notifier.ts`
- Modify: `backend/src/bootstrap.ts`
- Modify: `backend/tests/notifications.spec.ts`
- Modify: `backend/tests/http.direct-reply.mvp.spec.ts`
- Modify: `backend/tests/http.direct-reply.nonblocking.spec.ts`

- [ ] **Step 1: Write failing notification tests**
  Cover:
  - ack uses direct DingTalk send path
  - final summary uses sender context
  - no OpenClaw subprocess spawn remains in primary path

- [ ] **Step 2: Run notification tests to verify failure**
  Run: `cd backend && npm test -- notifications.spec.ts http.direct-reply.mvp.spec.ts http.direct-reply.nonblocking.spec.ts`

- [ ] **Step 3: Implement direct DingTalk sender**
  Requirements:
  - send normal text reply
  - support group reply via Stream/session context or conversation id
  - keep reply format fixed

- [ ] **Step 4: Wire new notifier in bootstrap**
  OpenClaw should no longer be required for runtime messaging.

- [ ] **Step 5: Run notification tests**
  Run: `cd backend && npm test -- notifications.spec.ts http.direct-reply.mvp.spec.ts http.direct-reply.nonblocking.spec.ts`

- [ ] **Step 6: Commit**

```bash
git add backend/src/notifications/dingtalk.ts backend/src/notifications/notifier.ts backend/src/bootstrap.ts backend/tests/notifications.spec.ts backend/tests/http.direct-reply.mvp.spec.ts backend/tests/http.direct-reply.nonblocking.spec.ts
git commit -m "feat: send dingtalk replies directly from backend"
```

### Task 8: Full Verification And Ops Cleanup

**Files:**
- Modify: `backend/.env.example`
- Modify: `docs/runbook.md`
- Modify: `docs/README.md`

- [ ] **Step 1: Update environment documentation**
  Document:
  - DingTalk Stream envs
  - provider commands/timeouts
  - deprecated OpenClaw envs

- [ ] **Step 2: Add runbook notes**
  Include:
  - how to rotate DingTalk secret
  - how to smoke-test Stream intake
  - how to verify Claude fallback to Codex

- [ ] **Step 3: Run full verification**
  Run: `cd backend && npm run typecheck`
  Run: `cd backend && npm test`

- [ ] **Step 4: Smoke-test manual flow**
  Verify:
  - DingTalk `review <mr-url>` creates one task
  - duplicate message id does not duplicate work
  - Claude success path writes GitLab findings and returns DingTalk summary
  - forced Claude failure falls back to Codex

- [ ] **Step 5: Commit**

```bash
git add backend/.env.example docs/runbook.md docs/README.md
git commit -m "docs: document direct dingtalk review bot"
```

## Implementation Notes

- Keep existing task/review persistence unless dedupe cannot be expressed with current `tasks.key`.
- Do not let provider subprocesses send messages or write GitLab comments directly.
- Keep user-visible ack/failure templates fixed in backend code.
- Treat provider raw output as untrusted until schema validation passes.
- Rotate the exposed DingTalk app secret before any production validation.
