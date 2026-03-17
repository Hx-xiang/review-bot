# OpenClaw Review Bot 模块边界文档

- 状态：Draft
- 类型：长期维护文档
- 最近更新：2026-03-17
- 依赖主文档：`docs/architecture/technical-architecture.md`

---

## 1. 文档目的

本文档在技术架构总纲的基础上，进一步回答以下问题：

- 系统应该稳定拆成哪些模块
- 每个模块的职责边界是什么
- 模块之间允许怎样依赖
- 当前代码分别落在哪些模块中
- 下一步重构时应该先拆什么、后拆什么

本文档重点不是目录美化，而是**职责分配与依赖控制**。

---

## 2. 模块划分原则

后续模块划分统一遵守以下原则：

### 2.1 模块先是职责单元，再是目录单元

一个模块成立的前提是：

- 它解决的是一类稳定问题
- 它对外暴露的能力相对清晰
- 它内部变化频率比外部接口更高

如果只是把几个文件放进一个文件夹，但职责仍然交叉，这不算模块化。

### 2.2 模块边界以用例和能力为主，不以技术类型为主

优先按下面这些边界拆：

- 任务编排
- 评审执行
- 规则管理
- 审计追踪
- 查询与管理
- 外部集成

而不是简单按：

- controller
- service
- util
- model

### 2.3 模块对外暴露稳定接口，对内保留实现自由度

模块外部只关心：

- 这个模块输入什么
- 输出什么
- 保证什么语义

不应该依赖它内部文件结构。

### 2.4 主执行链与管理查询链分离

系统中至少存在两条不同性质的链路：

1. **主执行链**：从消息触发到完成评审
2. **管理查询链**：任务、规则、审计的查询与管理

二者可共享数据模型，但不应共享一坨随意穿透的业务逻辑。

---

## 3. 建议稳定模块清单

建议后端逐步稳定为以下 8 个一级模块。

### 3.1 `message-ingress`

**职责**

- 接收消息输入
- 解析命令
- 提取上下文
- 将输入转换成内部用例参数

**不负责**

- 幂等判断
- 任务状态流转
- 评审执行
- 持久化细节

**当前对应代码**

- `src/handler.ts`（部分）
- `src/dingtalk/parseCommand.ts`
- `src/notifications/senderContext.ts`

**未来接口形态**

- `parseCommand(text) -> Command`
- `buildMessageContext(body) -> MessageContext`
- `dispatchCommand(command, context) -> UseCaseInput`

---

### 3.2 `task-orchestration`

**职责**

- 创建评审任务
- 管理幂等键
- 维护任务生命周期
- 处理失败重试、重复触发、状态查询
- 为任务准备执行上下文

**不负责**

- HTTP / 路由协议
- GitLab API 细节
- AI 调用细节

**当前对应代码**

- `src/handler.ts`（任务创建和状态查询相关部分）
- `src/worker-runner.ts`（状态切换相关部分）
- `src/store/taskRepo.ts` / `src/store/types.ts`（数据接口）

**未来应暴露的核心用例**

- `CreateReviewTaskUseCase`
- `RetryReviewTaskUseCase`
- `GetTaskStatusUseCase`
- `ListQueuedTasksUseCase`
- `MarkTaskRunningUseCase`
- `CompleteTaskUseCase`
- `FailTaskUseCase`

---

### 3.3 `review-engine`

**职责**

- 承载一次 review 的完整执行流程
- 获取评审所需材料
- 执行 checks
- 构造 prompt
- 调用 AI
- 归一化结果
- 选择是否回写 GitLab 评论

**不负责**

- 直接接收外部消息协议
- 任务列表查询
- 规则管理 UI

**当前对应代码**

- `src/review/buildPrompt.ts`
- `src/review/runChecks.ts`
- `src/review/worker.ts`
- `src/worker-runner.ts`（调度入口部分）

**建议进一步拆成的子能力**

- `review-material-loader`
- `check-executor`
- `prompt-builder`
- `ai-review-provider`
- `review-result-normalizer`
- `gitlab-comment-publisher`

**未来核心接口**

- `ExecuteReviewUseCase(taskId)`
- `prepareReviewMaterial(taskContext)`
- `runAutomatedChecks(repoPath)`
- `generateReview(material, rules)`
- `publishReviewResult(result, strategy)`

---

### 3.4 `review-rules`

**职责**

- 管理规则模板
- 管理项目与规则绑定关系
- 为任务生成规则快照
- 为评审引擎提供规则输入

**不负责**

- 直接运行评审
- 路由处理
- 通知发送

**当前对应代码**

- `src/modules/rules/*`
- `src/store/schema.ts` 中 rules / project_rule_bindings / task_rule_snapshots
- `src/store/drizzle.ts` 中对应 repo 实现
- `src/store/memory.ts` 中对应测试实现

**未来核心接口**

- `UpsertRuleUseCase`
- `BindRuleToProjectUseCase`
- `ListProjectRulesUseCase`
- `CreateTaskRuleSnapshotUseCase`
- `ResolveEffectiveRulesUseCase`

---

### 3.5 `audit-trail`

**职责**

- 记录任务事件
- 提供任务审计轨迹
- 为管理台和排障提供可追溯能力

**不负责**

- 业务主逻辑决策
- 消息回复
- 外部平台调用

**当前对应代码**

- `src/modules/audit/*`
- `src/store/*` 中 `auditRepo`

**未来核心接口**

- `RecordTaskEventUseCase`
- `ListTaskTimelineUseCase`
- `AppendSystemEvent(taskId, eventType, payload)`

---

### 3.6 `management-query`

**职责**

- 提供管理后台所需的读接口
- 聚合任务、规则、审计、快照等查询视图
- 隔离主执行链内部实现细节

**不负责**

- 主评审执行
- 外部消息接入
- 通知发送

**当前对应代码**

- `src/modules/tasks/*`
- `src/modules/rules/*`（查询部分）
- `src/modules/audit/*`
- `src/routes.ts` 中查询路由

**未来核心接口**

- `ListTasksQuery`
- `GetTaskDetailQuery`
- `GetTaskTimelineQuery`
- `ListRulesQuery`
- `GetRuleDetailQuery`
- `ListProjectRuleBindingsQuery`

---

### 3.7 `integrations`

**职责**

- 统一外部系统适配
- 对上层暴露稳定平台能力

**子模块建议**

- `integrations/gitlab`
- `integrations/notification`
- `integrations/ai`

**当前对应代码**

- `src/gitlab/client.ts`
- `src/notifications/notifier.ts`
- `src/review/worker.ts` 中 AI 调用部分

**未来核心接口**

- `GitLabMergeRequestGateway`
- `NotificationGateway`
- `AiReviewGateway`

---

### 3.8 `persistence`

**职责**

- 定义 repository interface
- 提供 MySQL / 内存等实现
- 管理 schema 与数据映射

**当前对应代码**

- `src/store/types.ts`
- `src/store/taskRepo.ts`
- `src/store/schema.ts`
- `src/store/drizzle.ts`
- `src/store/mysql.ts`
- `src/store/memory.ts`

**未来核心接口**

- `TaskRepository`
- `RuleRepository`
- `ProjectRuleBindingRepository`
- `TaskRuleSnapshotRepository`
- `AuditRepository`

---

## 4. 模块依赖矩阵

### 4.1 允许依赖方向

| 模块 | 可以依赖 | 不应依赖 |
|---|---|---|
| message-ingress | task-orchestration, management-query | persistence 实现、GitLab 具体 client、AI provider |
| task-orchestration | persistence 接口, review-rules, audit-trail, integrations/gitlab | HTTP 路由细节、Fastify reply |
| review-engine | integrations/gitlab, integrations/ai, review-rules, persistence 接口, audit-trail | HTTP / message 协议 |
| review-rules | persistence 接口 | handler / route / worker 具体实现 |
| audit-trail | persistence 接口 | GitLab / AI / HTTP |
| management-query | persistence 接口, audit-trail, review-rules | review-engine 内部执行细节 |
| integrations | 第三方 SDK / API | 上层业务模块 |
| persistence | DB driver / ORM | handler / routes / review-engine 业务逻辑 |

### 4.2 推荐调用方向图

```text
message-ingress
    |
    v
task-orchestration -------> review-rules
    |                           |
    v                           v
review-engine ------------> audit-trail
    |                           |
    v                           v
integrations <---------- persistence

management-query ---------> persistence
management-query ---------> audit-trail
management-query ---------> review-rules
```

说明：

- `task-orchestration` 是主链路的业务入口
- `review-engine` 是评审执行中心
- `management-query` 是旁路读模型，不反向控制主链路

---

## 5. 当前代码到目标模块的映射

### 5.1 建议映射表

| 当前文件 | 目标模块 | 说明 |
|---|---|---|
| `src/handler.ts` | message-ingress + task-orchestration | 需拆分 |
| `src/dingtalk/parseCommand.ts` | message-ingress | 保持 |
| `src/worker-runner.ts` | interfaces/worker + task-orchestration + review-engine | 需瘦身 |
| `src/review/buildPrompt.ts` | review-engine | 保持 |
| `src/review/runChecks.ts` | review-engine | 保持 |
| `src/review/worker.ts` | review-engine + integrations/ai + integrations/gitlab | 需拆分 |
| `src/modules/tasks/*` | management-query | 保持并扩展 |
| `src/modules/rules/*` | review-rules + management-query | 读写职责可继续明确 |
| `src/modules/audit/*` | audit-trail + management-query | 查询保留 |
| `src/gitlab/client.ts` | integrations/gitlab | 保持 |
| `src/notifications/notifier.ts` | integrations/notification | 保持但需抽象 |
| `src/store/*` | persistence | 保持 |
| `src/bootstrap.ts` | bootstrap | 保持 |
| `src/index.ts` | bootstrap | 保持 |
| `src/server.ts` | interfaces/http | 可重归类 |
| `src/routes.ts` | interfaces/http | 可重归类 |

---

## 6. 高优先级边界调整建议

### 6.1 第一优先级：抽出任务用例层

#### 当前问题

`handler.ts` 直接完成了：

- 解析命令
- 拉 GitLab 获取 SHA
- 算幂等键
- 查任务
- 创建/重试任务

#### 建议动作

新增明确的任务用例：

- `createReviewTask(input)`
- `retryFailedTask(input)`
- `getTaskStatus(input)`

#### 目标效果

让 `handler.ts` 退化成：

- parse input
- call usecase
- format reply

这一步是模块化的起点。

### 6.2 第二优先级：抽出 review 执行总用例

#### 当前问题

`worker-runner.ts` 直接拼接主评审流程。

#### 建议动作

新增：

- `executeQueuedReviewTask(taskId)`
- `executeReviewTask(taskContext)`

#### 目标效果

让 worker 只做调度，不做业务编排。

### 6.3 第三优先级：拆开 review-engine 内部 adapter 与能力

#### 当前问题

`review/worker.ts` 过大，已经同时处理：

- GitLab 读取
- checks
- prompt
- AI 调用
- comment 回写

#### 建议动作

把它拆成：

- `review/application/executeReview.ts`
- `review/domain/promptBuilder.ts`
- `review/domain/resultNormalizer.ts`
- `integrations/ai/openrouterReviewClient.ts`
- `integrations/gitlab/gitlabCommentPublisher.ts`

#### 目标效果

以后接入别的 AI provider、别的评论策略、别的规则来源会更稳。

---

## 7. 模块接口建议

这里给出一组适合作为后续代码落地的接口草案。

### 7.1 task-orchestration

```ts
interface CreateReviewTaskInput {
  mrUrl: string
  senderContext?: SenderContext
}

interface CreateReviewTaskResult {
  taskId: string
  status: 'queued' | 'running' | 'success' | 'failed'
  replyText: string
}
```

### 7.2 review-engine

```ts
interface ExecuteReviewTaskInput {
  taskId: string
}

interface ExecuteReviewTaskResult {
  taskId: string
  status: 'success' | 'failed'
  summary?: string
}
```

### 7.3 review-rules

```ts
interface EffectiveRuleSet {
  globalRules: RuleRecord[]
  projectRules: RuleRecord[]
  snapshots: TaskRuleSnapshot[]
}
```

### 7.4 audit-trail

```ts
interface TaskTimelineItem {
  id: string
  taskId: string
  eventType: string
  eventPayload?: Record<string, unknown>
  createdAt: number
}
```

这些接口不是最终实现，但适合作为模块之间的契约基线。

---

## 8. 推荐目录方案

考虑当前代码演进成本，推荐采用**渐进模块目录**，而不是一步切到复杂 DDD 结构。

### 8.1 推荐目录

```text
backend/src/
  bootstrap/
    index.ts
    createAppServices.ts

  interfaces/
    http/
      routes.ts
      server.ts
    message/
      handler.ts
      parseCommand.ts
    worker/
      workerRunner.ts

  modules/
    task-orchestration/
      usecases/
      dto/
      index.ts
    review-engine/
      usecases/
      services/
      index.ts
    review-rules/
      usecases/
      dto/
      index.ts
    audit-trail/
      usecases/
      dto/
      index.ts
    management-query/
      tasks/
      rules/
      audit/

  integrations/
    gitlab/
    notification/
    ai/

  persistence/
    schema/
    repositories/
    mysql/
    memory/
```

### 8.2 为什么不建议一步切得更细

如果现在直接切成：

- domain
- application
- infrastructure
- interface

并且每个领域都再切 entity / repository / service / usecase，
会导致当前项目在业务规模还没完全稳定前，先被结构复杂度拖住。

所以现阶段更适合：

- 先按**模块**归位
- 再在模块内部逐渐细化层次

---

## 9. 模块治理规则

后续每新增一个模块，建议回答这 5 个问题：

1. 这个模块的唯一职责是什么？
2. 它的输入输出是什么？
3. 谁可以调用它？
4. 它依赖哪些外部能力？
5. 如果它膨胀了，下一层子模块应该怎么拆？

如果回答不清楚，就说明模块定义还不稳。

---

## 10. 当前建议结论

基于当前代码状态，建议按下面顺序推进模块化：

### Step 1
先明确：

- `message-ingress`
- `task-orchestration`
- `review-engine`

这是主链路的三大核心模块。

### Step 2
再明确：

- `review-rules`
- `audit-trail`
- `management-query`

这是配置、追踪、管理能力模块。

### Step 3
最后统一：

- `integrations`
- `persistence`
- `bootstrap`

这是平台与技术实现模块。

---

## 11. 与主文档的关系

- `technical-architecture.md`：回答“系统整体怎么分层、为什么这样分”
- `module-boundaries.md`：回答“具体拆成哪些模块、边界怎么卡、如何迁移”

后续若发生模块新增、合并、拆分，应优先更新本文档，再回到总纲中同步摘要。
