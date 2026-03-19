# Review Bot Port 17001 Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** 将 review-bot 默认端口与调用入口统一到 17001，并完成运行态验证。

**Architecture:** 先用测试锁定默认端口和关键调用入口，再修改配置/文档/skill，最后重启 PM2 并做 health 验证。保持单端口策略，不引入兼容层，避免继续把请求误打到其他旧端口服务。

**Tech Stack:** TypeScript, Vitest, Fastify, PM2, OpenClaw skills

---

### Task 1: 锁定默认端口行为

**Files:**
- Modify: `backend/tests/config.spec.ts`
- Modify: `backend/src/config.ts`
- Test: `backend/tests/config.spec.ts`

**Step 1: Write the failing test**

将 `backend/tests/config.spec.ts` 中默认端口断言从 `17001` 改为 `17001`。

**Step 2: Run test to verify it fails**

Run: `npm test -- tests/config.spec.ts`
Expected: FAIL，显示默认端口仍不是 `17001`

**Step 3: Write minimal implementation**

将 `backend/src/config.ts` 中默认端口改为 `17001`。

**Step 4: Run test to verify it passes**

Run: `npm test -- tests/config.spec.ts`
Expected: PASS

**Step 5: Commit**

```bash
git add backend/tests/config.spec.ts backend/src/config.ts
git commit -m "fix: change review-bot default port to 17001"
```

### Task 2: 统一环境变量与调用入口

**Files:**
- Modify: `backend/.env`
- Modify: `backend/.env.example`
- Modify: `skills/review-bot-dispatch/SKILL.md`
- Modify: `~/.openclaw/workspace/skills/review-bot/SKILL.md`

**Step 1: Write the failing check**

用搜索确认以上文件仍包含 `localhost:17001` / `PORT=17001`。

**Step 2: Run check to verify it fails**

Run: `rg -n 'localhost:17001|PORT=17001' backend/.env backend/.env.example skills/review-bot-dispatch/SKILL.md ~/.openclaw/workspace/skills/review-bot/SKILL.md`
Expected: 有匹配输出

**Step 3: Write minimal implementation**

统一改为 `17001`，保持现有文案和行为不变。

**Step 4: Run check to verify it passes**

Run: `rg -n 'localhost:17001|PORT=17001' ...`
Expected: 无匹配输出

**Step 5: Commit**

```bash
git add backend/.env backend/.env.example skills/review-bot-dispatch/SKILL.md ~/.openclaw/workspace/skills/review-bot/SKILL.md
git commit -m "fix: update review-bot port references to 17001"
```

### Task 3: 同步测试与文档

**Files:**
- Modify: `backend/tests/http.direct-reply.nonblocking.spec.ts`
- Modify: `backend/tests/http.direct-reply.mvp.spec.ts`
- Modify: `backend/tests/message-flow.spec.ts`
- Modify: `backend/tests/observability.spec.ts`
- Modify: `backend/tests/http.routes.spec.ts`
- Modify: `backend/README.md`
- Modify: `docs/runbook.md`

**Step 1: Write the failing check**

搜索 review-bot 仓库内残留的旧端口引用。

**Step 2: Run check to verify it fails**

Run: `rg -n '17001|legacy-port' backend/tests backend/README.md docs/runbook.md`
Expected: 有匹配输出

**Step 3: Write minimal implementation**

把 review-bot 相关默认端口/示例改成 `17001`，所有配置与文档统一避免出现旧端口字面量。

**Step 4: Run test/check to verify it passes**

Run: `rg -n '17001|legacy-port' backend/tests backend/README.md docs/runbook.md`
Expected: 不再出现旧端口字面量，或仅剩 legacy-port 文案

**Step 5: Commit**

```bash
git add backend/tests backend/README.md docs/runbook.md
git commit -m "test/docs: align review-bot defaults with port 17001"
```

### Task 4: 全量验证与运行态切换

**Files:**
- Modify: none (unless verification reveals issues)

**Step 1: Run focused verification**

Run: `npm test -- tests/config.spec.ts tests/http.routes.spec.ts tests/message-flow.spec.ts tests/observability.spec.ts tests/http.direct-reply.mvp.spec.ts tests/http.direct-reply.nonblocking.spec.ts`
Expected: PASS

**Step 2: Run full suite**

Run: `npm test`
Expected: PASS

**Step 3: Restart runtime**

Run: `pm2 restart review-bot`
Expected: process online

**Step 4: Verify health endpoint**

Run: `curl -sS http://127.0.0.1:17001/health`
Expected: 返回 JSON 健康状态

**Step 5: Final grep**

Run: `rg -n 'localhost:17001|127\.0\.0\.1:17001|PORT=17001|REVIEW_BOT_URL=http://localhost:17001' backend docs skills ~/.openclaw/workspace/skills/review-bot/SKILL.md`
Expected: review-bot 相关入口不再残留旧端口引用
