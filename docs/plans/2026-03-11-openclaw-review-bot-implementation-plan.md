# OpenClaw DingTalk→GitLab Review Bot Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Build an MVP that accepts `@bot review <MR_URL>` from DingTalk, runs OpenClaw-driven MR review (including lint/typecheck/unit), and posts structured summary back to DingTalk.

**Architecture:** Use scheme-2 split: Adapter/Gateway handles DingTalk protocol + auth + task state; Review Worker handles GitLab data retrieval, local checkout, checks, and AI review generation. Persist task state in SQLite for idempotency and visibility.

**Tech Stack:** Node.js 20+, TypeScript, Fastify, SQLite (better-sqlite3), GitLab REST API v4, DingTalk robot webhook/API.

---

### Task 1: Bootstrap project and runtime config

**Files:**
- Create: `package.json`
- Create: `tsconfig.json`
- Create: `.env.example`
- Create: `src/config.ts`
- Create: `README.md`

**Step 1: Write the failing config test**

Create `tests/config.spec.ts`:
```ts
import { loadConfig } from '../src/config'

test('throws when required env missing', () => {
  expect(() => loadConfig({} as any)).toThrow(/GITLAB_BASE_URL/)
})
```

**Step 2: Run test to verify it fails**

Run: `npm test -- tests/config.spec.ts`
Expected: FAIL (module/function missing)

**Step 3: Write minimal implementation**

Implement `loadConfig()` in `src/config.ts` validating required vars:
- `GITLAB_BASE_URL`
- `GITLAB_TOKEN`
- `DINGTALK_APP_KEY`/`DINGTALK_APP_SECRET` (or webhook token mode)
- `OPENCLAW_GATEWAY_URL` (if needed)

**Step 4: Run test to verify it passes**

Run: `npm test -- tests/config.spec.ts`
Expected: PASS

**Step 5: Commit**

```bash
git add package.json tsconfig.json .env.example src/config.ts tests/config.spec.ts README.md
git commit -m "chore: bootstrap project and typed env config"
```

### Task 2: Implement DingTalk command parser + request verification

**Files:**
- Create: `src/dingtalk/verify.ts`
- Create: `src/dingtalk/parseCommand.ts`
- Test: `tests/dingtalk.parse.spec.ts`

**Step 1: Write failing parser tests**

Test cases:
- `@bot review <MR_URL>` => `{action:'review', mrUrl}`
- invalid command => parse error
- unsupported action => parse error

**Step 2: Run tests (expect fail)**

Run: `npm test -- tests/dingtalk.parse.spec.ts`

**Step 3: Implement parser and signature verifier**

- Parse plain text + mention payload
- Verify DingTalk signature/timestamp (if callback mode)

**Step 4: Run tests (expect pass)**

Run: `npm test -- tests/dingtalk.parse.spec.ts`

**Step 5: Commit**

```bash
git add src/dingtalk tests/dingtalk.parse.spec.ts
git commit -m "feat: add DingTalk command parsing and verification"
```

### Task 3: Build GitLab client (MR metadata + changes + note)

**Files:**
- Create: `src/gitlab/client.ts`
- Test: `tests/gitlab.client.spec.ts`

**Step 1: Write failing tests (mock HTTP)**

Cases:
- fetch MR success
- fetch MR changes success
- post note success
- 403 mapped to permission error

**Step 2: Run tests (expect fail)**

Run: `npm test -- tests/gitlab.client.spec.ts`

**Step 3: Implement minimal client**

Functions:
- `getMergeRequest(projectPath, iid)`
- `getMergeRequestChanges(projectPath, iid)`
- `postMergeRequestNote(projectPath, iid, body)`

**Step 4: Run tests (expect pass)**

Run: `npm test -- tests/gitlab.client.spec.ts`

**Step 5: Commit**

```bash
git add src/gitlab tests/gitlab.client.spec.ts
git commit -m "feat: implement GitLab v4 client for MR read/write"
```

### Task 4: Add task store and idempotency key

**Files:**
- Create: `src/store/db.ts`
- Create: `src/store/taskRepo.ts`
- Test: `tests/taskRepo.spec.ts`

**Step 1: Write failing tests**

- create task
- dedupe by `project:iid:headSha`
- update status lifecycle: queued/running/success/failed/stale

**Step 2: Run tests (expect fail)**

Run: `npm test -- tests/taskRepo.spec.ts`

**Step 3: Implement SQLite-backed repo**

Schema minimal:
- `tasks(id, key, status, mr_url, result_json, created_at, updated_at)`

**Step 4: Run tests (expect pass)**

Run: `npm test -- tests/taskRepo.spec.ts`

**Step 5: Commit**

```bash
git add src/store tests/taskRepo.spec.ts
git commit -m "feat: add task repository with idempotency"
```

### Task 5: Review worker (checkout + checks + prompt assembly)

**Files:**
- Create: `src/review/worker.ts`
- Create: `src/review/buildPrompt.ts`
- Create: `src/review/runChecks.ts`
- Test: `tests/review.worker.spec.ts`

**Step 1: Write failing tests**

- builds structured review report shape
- maps check failures into blocking findings
- handles no-change MR gracefully

**Step 2: Run tests (expect fail)**

Run: `npm test -- tests/review.worker.spec.ts`

**Step 3: Implement minimal worker**

- fetch MR + changes
- local checkout (temp dir)
- run checks: lint, typecheck, unit (project-configurable)
- produce output shape:
  - summary
  - blocking_findings[]
  - suggestions[]
  - checks

**Step 4: Run tests (expect pass)**

Run: `npm test -- tests/review.worker.spec.ts`

**Step 5: Commit**

```bash
git add src/review tests/review.worker.spec.ts
git commit -m "feat: implement review worker pipeline"
```

### Task 6: Router API + DingTalk reply rendering

**Files:**
- Create: `src/server.ts`
- Create: `src/routes/dingtalkWebhook.ts`
- Create: `src/dingtalk/renderReply.ts`
- Test: `tests/webhook.e2e.spec.ts`

**Step 1: Write failing e2e test**

- POST webhook payload
- verify: creates task and returns ack
- when task completes: sends formatted result

**Step 2: Run test (expect fail)**

Run: `npm test -- tests/webhook.e2e.spec.ts`

**Step 3: Implement endpoints**

- `/webhook/dingtalk` parse + auth + enqueue
- `/tasks/:id` status query

**Step 4: Run test (expect pass)**

Run: `npm test -- tests/webhook.e2e.spec.ts`

**Step 5: Commit**

```bash
git add src/server.ts src/routes src/dingtalk/renderReply.ts tests/webhook.e2e.spec.ts
git commit -m "feat: add DingTalk webhook route and reply formatter"
```

### Task 7: GitLab comment mode toggle (Phase 2-ready, default off)

**Files:**
- Modify: `src/config.ts`
- Modify: `src/review/worker.ts`
- Test: `tests/gitlab.commentMode.spec.ts`

**Step 1: Write failing tests**

- `GITLAB_COMMENT_MODE=off` => no post
- `on` => post summary note

**Step 2: Run tests (expect fail)**

Run: `npm test -- tests/gitlab.commentMode.spec.ts`

**Step 3: Implement feature flag**

Add `GITLAB_COMMENT_MODE` and gated note posting.

**Step 4: Run tests (expect pass)**

Run: `npm test -- tests/gitlab.commentMode.spec.ts`

**Step 5: Commit**

```bash
git add src/config.ts src/review/worker.ts tests/gitlab.commentMode.spec.ts
git commit -m "feat: add GitLab comment mode feature flag"
```

### Task 8: Verification and handoff docs

**Files:**
- Create: `docs/runbook.md`
- Create: `docs/ops-checklist.md`
- Modify: `README.md`

**Step 1: Write failing smoke checklist item**

Checklist includes:
- env check
- webhook check
- MR read check
- DingTalk reply check

**Step 2: Run full verification**

Run:
- `npm run lint`
- `npm run typecheck`
- `npm test`
- one manual end-to-end via real MR URL

Expected: all pass, task status success, DingTalk receives result.

**Step 3: Document known limits**

- merged MR handling
- huge diff truncation strategy
- token scope requirements

**Step 4: Commit**

```bash
git add docs README.md
git commit -m "docs: add runbook and ops checklist for review bot MVP"
```

---

## Non-Goals (MVP)

- Automatic code modification/push
- Auto-merge
- Multi-channel parity beyond DingTalk
- Semantic code graph index

## Rollout

1. Internal dry-run in 1 project (comment-only to DingTalk)
2. Enable team pilot with 3-5 users
3. Measure false-positive rate, avg latency, completion rate
4. Decide Phase-2 enablement (`GITLAB_COMMENT_MODE=on`)

---

## Confirmed Product Constraints (This Iteration)

1. Review-only bot in MVP:
   - no auto-merge
   - no auto-fix
   - no direct code modification by bot
2. Status query via unique key (`task_id` / idempotency key)
3. Polling backoff policy: 1m -> 2m -> 4m -> 8m, then timeout (`failed_timeout`)
4. Coverage requirement: all changed files in MR must be reviewed

---

## Post-MVP Iteration Backlog (Stability & Long-term)

### Iteration A: Reliability Hardening

- Add persistent queue with retry policy and dead-letter handling
- Add circuit breaker for GitLab API/DingTalk API transient failures
- Add per-project concurrency limits and queue fairness
- Add deterministic timeout categories: `infra_timeout`, `analysis_timeout`, `rate_limited`

### Iteration B: Review Quality Governance

- Introduce evidence-gated findings (drop comments without evidence)
- Add false-positive feedback loop (`/feedback task_id`) and weekly tuning
- Add findings taxonomy (security/perf/readability/testability)
- Add reviewer confidence score and suppression policy

### Iteration C: Observability & Ops

- Add dashboard metrics: completion rate, p95 latency, false-positive rate, token cost
- Add traceable audit logs for who triggered what and why it failed
- Add runbook automation for common incidents (token expired, API 403/429)

### Iteration D: Scale & Reuse

- Add multi-channel trigger support (webhook/CLI) reusing same task protocol
- Add project-specific rule packs (frontend/backend/monorepo)
- Optional GitLab inline comment mode with feature flag and rollout by allowlist

### Iteration E: Intelligent Coverage Control

- Keep full changed-file coverage but prioritize output severity by risk model
- Add large-MR summarization mode while preserving per-file result records
- Add "skipped reason" reporting when hard limits are reached
