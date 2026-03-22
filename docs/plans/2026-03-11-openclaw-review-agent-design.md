# OpenClaw Review Bot 设计文档（MVP）

## 架构变更说明（2026-03-13）
原方案使用 DingTalk outgoing webhook + 签名验证接收消息。
**当前实现改为通过 OpenClaw channel 接入钉钉消息**，无需 webhook endpoint，无需签名验证。
消息流：钉钉 → OpenClaw channel → handler.ts → TaskRepo → worker-runner.ts → 回复钉钉

---

- 日期：2026-03-11
- 目标：基于钉钉 @ 触发，完成 GitLab MR 代码评审与结果返回
- 方案：方案2（路由 Agent + Review Agent）
- 优先级：B（打通流程）> A（评审质量）> C（自动修复）

---

## 1. 范围与阶段

### MVP（Phase 1）
1. 钉钉群 @ 机器人 + MR 链接触发 review
2. 路由 Agent 解析命令并分发给 Review Agent
3. Review Agent 拉取 MR 变更并运行检查（lint/typecheck/unit）
4. 返回结构化评审结果到钉钉（先不回写 GitLab）

### Phase 2
1. 支持回写 GitLab MR 评论（总评 + 行级）
2. 增加 `--quick/--full` 模式

### Phase 3
1. 低风险自动修复（safe auto-fix）
2. 可选自动创建 bot 修复 MR

---

## 2. 架构设计

### 组件
- **DingTalk Bot Adapter**：接收 @ 消息事件
- **Router Agent**：命令解析、鉴权、任务编排、去重与限流
- **Review Agent**：执行代码拉取、分析、测试、评审输出
- **GitLab API Client**：读取 MR 信息（Phase 2 起支持评论回写）
- **Result Store（轻量）**：保存任务状态和结果摘要

### 责任边界
- Router Agent 不做代码分析
- Review Agent 不处理多渠道协议差异

---

## 3. 命令协议（MVP）

- `@bot review <MR_URL>`

后续扩展：
- `@bot review <MR_URL> --quick`
- `@bot review <MR_URL> --full`
- `@bot status <task_id>`

---

## 4. 数据流

1. 用户在钉钉发送 `@bot review <MR_URL>`
2. Adapter -> Router Agent
3. Router Agent：
   - 校验用户权限
   - 解析 MR URL
   - 幂等键：`project_id:mr_iid:head_sha`
   - 创建任务并派发 Review Agent
4. Review Agent：
   - 拉取 MR 元数据和 diff
   - checkout 源分支/目标分支
   - 运行 lint/typecheck/unit
   - 生成结构化评审报告
5. Router Agent 汇总并返回钉钉

---

## 5. 上下文与会话清理

- 每个 MR + head SHA 使用独立会话
- 任务完成即销毁会话
- 无活动 60 分钟自动清理
- 新 push 导致 head SHA 变化，旧任务标记 stale

---

## 6. 评审输出规范

每条问题格式：
- Severity: blocker/high/medium/low
- Location: 文件+行号（可空）
- Evidence: 证据（代码片段/报错）
- Why: 风险说明
- Suggestion: 可执行修复建议

并输出：
- 总结（3-6 条）
- 必改项清单
- 非阻断建议
- 测试执行结果摘要

---

## 7. 风险与控制

### 风险
1. 误报过多导致团队弃用
2. 任务耗时长导致群聊体验差
3. Token 权限过大造成安全风险

### 控制
1. 初期只输出高置信问题（blocking-first）
2. 异步处理 + 状态可查询
3. 最小权限 token + 审计日志

---

## 8. 验收标准（MVP）

1. 从钉钉命令到返回结果成功率 > 95%
2. 单任务平均耗时 < 5 分钟（中等 MR）
3. 报告格式稳定，包含必改项和测试摘要
4. 同一 MR 重复触发能正确去重

---

## 9. 后续实施清单（简版）

1. 搭建 DingTalk Adapter 与 Router Agent
2. 封装 GitLab 读取接口（MR 元信息 + changes）
3. 实现 Review Agent 执行链
4. 定义结果存储结构与 task_id 查询
5. 灰度上线到 1-2 个项目

---

## 10. 已确认产品决策（2026-03-11）

1. 机器人仅做代码评审：
   - 不自动合并
   - 不自动修复
   - 不代替作者解决评审问题

2. 任务状态查询：
   - 通过唯一 key 查询状态（task_id / idempotency_key）
   - 支持主动查询命令：`@bot status <task_id>`

3. 轮询与超时策略：
   - 轮询退避：1min -> 2min -> 4min -> 8min
   - 达到全局超时后标记 `failed_timeout`

4. 评审覆盖要求：
   - MVP 要求覆盖 MR 中所有变更文件（changed files）
   - 覆盖结果需在报告中明确列出（reviewed / skipped）

5. Service 技术栈确认：
   - Node.js 20+
   - TypeScript
   - Fastify
   - SQLite（MVP，后续可升级 PostgreSQL/Redis queue）

---

## 11. 端到端消息流（Channel -> Router Agent -> Service -> Review Agent）

### A. 触发与入队
1. 钉钉消息进入 OpenClaw channel：`@bot review <MR_URL>`
2. Main/Router Agent 解析命令并提取参数（MR URL、触发人、时间戳）
3. Router Agent 调用 Service 的 `POST /tasks/review`：
   - 入参：`mr_url`, `trigger_user`, `channel_message_id`, `trace_id`
4. Service 生成 `task_id` 和幂等键（`project:iid:head_sha`）并入库：
   - 新任务 -> `queued`
   - 重复任务 -> 返回已有 `task_id`

### B. 执行分发（Service -> Review Agent）
5. Service 拉起 Review Agent 执行（可通过 OpenClaw session spawn/send）：
   - 传入：`task_id`, `mr_url`, `trace_id`, 执行模式（full）
6. Review Agent 开始工作并把状态写回 Service：`running`

### C. 评审执行（Review Agent）
7. Review Agent 拉取 GitLab MR 信息与 changes
8. 本地 checkout 分支并运行 lint/typecheck/unit
9. 对 changed files 全覆盖评审，生成结构化结果：
   - summary
   - blocking findings
   - non-blocking suggestions
   - checks
   - coverage（reviewed/skipped + reason）

### D. 回传与通知（Review Agent -> Service -> DingTalk）
10. Review Agent 调用 Service `POST /tasks/:task_id/result` 回传结果
11. Service 更新任务状态：
   - 成功：`success`
   - 失败：`failed` / `failed_timeout`
12. Service 通知 Router Agent（或 Router Agent轮询）
13. Router Agent 将结果发送回钉钉原会话（reply to current message/thread）

### E. 状态查询与超时
14. 用户可发送：`@bot status <task_id>`
15. Router Agent 调 Service `GET /tasks/:task_id`
16. 若超过全局超时：Service 标记 `failed_timeout` 并回钉钉超时提示

---

## 12. MVP 最终确认清单（2026-03-11）

1. 命令集：仅 `review` / `status`
2. 输出渠道：仅钉钉
3. 评审范围：MR changed files 全覆盖
4. 检查执行：拉取代码到本地隔离目录后执行 `lint/typecheck/unit`（存在才执行，不存在标记 skipped）
5. 全局超时：20 分钟
6. 轮询退避：1m -> 2m -> 4m -> 8m
7. 幂等键：`project + mr_iid + head_sha`
8. 并发：同项目串行
9. 权限：一期不做细粒度白名单（限定指定群）
10. 部署：先在本机 `openclaw-review` 跑 PoC
