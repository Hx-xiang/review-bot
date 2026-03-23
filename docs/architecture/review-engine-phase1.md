# Review Engine Phase 1 设计

- 状态：Proposed
- 类型：架构设计文档
- 最近更新：2026-03-20
- 关联文档：
  - `docs/architecture/review-execution-evolution.md`
  - `docs/architecture/technical-architecture.md`

---

## 1. 目标

Phase 1 只解决一件事：

> 在不改变外部行为的前提下，把当前直连 OpenRouter 的 review 执行链抽象成可插拔 `ReviewEngine`

本阶段不做：

- sandbox runtime
- 后台 UI
- skill 的完整执行
- 队列系统替换

---

## 2. 当前切点

当前主执行链如下：

```text
worker-runner.ts
  -> runReview(...)
  -> publishFindings(...)
  -> repo.updateStatus(...)
  -> notifier
```

问题在于：

- `runReview()` 同时承担材料准备、检查执行、prompt 构造、LLM 调用和结果归一化
- `worker-runner.ts` 直接感知 OpenRouter 配置
- 执行配置只能来自 `AppConfig`，不能来自任务级 profile

因此 Phase 1 的第一刀应落在：

- `review/worker.ts`
- `worker-runner.ts`
- `config.ts`
- `store/schema.ts` / `store/types.ts`

---

## 3. 目标模块结构

建议新增一个显式的 `review-engine` 边界。

```text
backend/src/review-engine/
  types.ts
  interface.ts
  api-engine.ts
  material.ts
  result.ts
```

现有模块建议演进为：

- `review/buildPrompt.ts`：保留，供 `api-engine` 使用
- `review/runChecks.ts`：保留，供 engine 调用
- `review/worker.ts`：逐步下沉或被 `api-engine.ts` 取代
- `worker-runner.ts`：只负责调度、状态流转、结果发布

---

## 4. 接口草案

### 4.1 ReviewProfile

```ts
export interface ReviewProfile {
  id: string
  name: string
  engineType: 'api' | 'sandbox'
  provider: string
  model?: string
  skillPackageId?: string
  timeoutSeconds: number
  enabled: boolean
}
```

### 4.2 ReviewTaskContext

```ts
export interface ReviewTaskContext {
  taskId: string
  mrUrl: string
  projectPath: string
  mrIid: number
  headSha?: string
}
```

### 4.3 ReviewEngine

```ts
export interface ReviewEngine {
  readonly engineType: 'api' | 'sandbox'

  run(input: {
    task: ReviewTaskContext
    profile: ReviewProfile
  }): Promise<ReviewResult>
}
```

### 4.4 ReviewEngineRegistry

```ts
export interface ReviewEngineRegistry {
  get(profile: ReviewProfile): ReviewEngine
}
```

### 4.5 Prompt Builder 输入

Phase 1 推荐把 prompt builder 的输入显式化：

```ts
export interface PromptBuildInput {
  mr: GitLabMergeRequest
  changes: GitLabMergeRequestChange[]
  skillPackage?: SkillPackage
  profile: ReviewProfile
}
```

这样 `api-engine` 不需要知道 prompt 内部细节，只负责准备材料。

---

## 5. Phase 1 推荐实现

Phase 1 只实现一个 engine：

- `ApiReviewEngine`

内部逻辑基本复用当前 `runReview()`：

1. 用 GitLab client 拉 MR 和 changes
2. 运行 checks
3. 根据 profile 中的 model / skill package 生成 prompt
4. 调用 OpenRouter
5. 归一化为统一 `ReviewResult`

这样做的目的不是立刻增强能力，而是先把“执行方式”从“业务调度”里拆出来。

---

## 6. 数据模型建议

当前已有：

- `rules`
- `project_rule_bindings`
- `task_rule_snapshots`

Phase 1 不建议直接复用这些表去承载 profile。建议新增更明确的模型。

### 6.1 `review_profiles`

建议字段：

- `id`
- `name`
- `engine_type`
- `provider`
- `model`
- `skill_package_id`
- `timeout_seconds`
- `enabled`
- `created_at`
- `updated_at`

### 6.2 `project_review_profiles`

建议字段：

- `id`
- `project_path`
- `review_profile_id`
- `enabled`
- `priority`
- `created_at`
- `updated_at`

语义：

- 一个项目可绑定多个 profile
- 当前阶段先只取优先级最高且启用的一个
- 后续可扩展 quick/full 或不同触发来源

### 6.3 `skill_packages`

建议字段：

- `id`
- `code`
- `name`
- `description`
- `enabled`
- `content_json`
- `version`
- `created_at`
- `updated_at`

---

## 7. 与当前 `rules` 的关系

建议不要立刻删除 `rules` 表，但要明确关系：

- `rules`：当前已有的规则模板能力
- `skill_packages`：后续 review 执行配置的统一抽象

Phase 1 可先允许：

- `skill_package.content_json` 引用一组规则 code
- 或直接内嵌 reviewPrinciples / checkPolicy / toolPolicy

等 engine 体系稳定后，再决定是否把 `rules` 并入 `skill_packages`。

当前建议是：

> 先并存，不做表级合并

这样迁移风险最低。

---

## 8. 配置流转建议

当前配置来源是：

- 全局 `.env`

Phase 1 后建议拆成两层：

### 8.1 全局运行配置

仍放在 `AppConfig`：

- GitLab 连接
- DB 连接
- notifier 相关配置
- 默认 provider 凭证

### 8.2 任务执行配置

来自 `ReviewProfile`：

- engine type
- model
- timeout
- skill package

这样可以避免把每个项目的 review 策略继续塞进环境变量。

---

## 9. worker-runner 改造建议

Phase 1 后，`worker-runner.ts` 应只负责：

1. 取队列任务
2. 根据项目找到生效的 `ReviewProfile`
3. 从 registry 获取 engine
4. 调用 `engine.run(...)`
5. 发布 GitLab 评论与通知
6. 更新任务状态

建议目标结构：

```ts
const profile = await reviewProfileResolver.resolve(projectPath)
const engine = engineRegistry.get(profile)
const result = await engine.run({ task, profile })
```

这样后续新增 sandbox engine 时，`worker-runner` 无需继续改主流程。

---

## 10. prompt 与 skill 的 Phase 1 落地方式

Phase 1 不做真正 sandbox skill，只做“skill package 的 API 映射”。

推荐方式：

- `buildPrompt()` 增加可选 `skillPackage`
- 将 `reviewPrinciples`、`checkPolicy`、语言规则追加到 prompt
- 输出格式仍保持当前 `ReviewResult` 契约

也就是说：

- Phase 1 的 skill 是“可配置 review 策略”
- 不是“可执行 agent skill”

### 推荐伪代码

```ts
const profile = await reviewProfileResolver.resolve(projectPath)
const skillPackage = profile.skillPackageId
  ? await skillPackageRepo.get(profile.skillPackageId)
  : undefined

const prompt = buildPrompt({
  mr,
  changes,
  profile,
  skillPackage,
})
```

### 推荐多轮扩展点

Phase 1 保持单轮默认，但接口应允许后续扩展为多轮：

```ts
export interface ApiReviewExecutionOptions {
  mode?: 'single-pass' | 'two-pass'
}
```

其中：

- `single-pass`：当前默认
- `two-pass`：第一轮抽取 findings，第二轮归一化 summary 与输出结构

这一步是必须的，因为它能保证未来 sandbox engine 和当前 api-engine 用的是同一套配置模型。

---

## 11. 最小迁移步骤

建议按下面顺序推进：

1. 新增 `review-engine/types.ts` 与 `interface.ts`
2. 新增 `api-engine.ts`，内部先复用当前 `runReview()` 逻辑
3. 新增 `review_profiles` / `skill_packages` / `project_review_profiles` schema
4. 在 `store` 中补 repo interface 与 drizzle 实现
5. 在 `worker-runner.ts` 中改为通过 profile + engine 执行
6. 保持 `/message`、任务表、通知逻辑不变

---

## 12. 风险与控制

### 风险

- 改造后执行路径变长，短期内更复杂
- profile 未配置时会影响现有任务执行
- 新旧规则模型并存，容易让概念混乱

### 控制

- Phase 1 提供默认 profile 回退
- 先保留现有 `.env` 默认 model 逻辑
- `skill_packages` 先做最小结构，不追求一步到位
- 通过集成测试锁定 `worker-runner -> engine -> notifier` 主链路

---

## 13. 本阶段完成标准

满足以下条件即可视为 Phase 1 完成：

- Review 执行入口不再直接写死在 `worker-runner.ts`
- 可通过项目绑定选择 `ReviewProfile`
- `api-engine` 能完整替代当前 `runReview()` 路径
- skill package 至少能影响 prompt 构造
- 外部接口和用户行为保持不变
