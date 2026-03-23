# Review 执行架构演进

- 状态：Proposed
- 类型：架构设计文档
- 最近更新：2026-03-20
- 关联主文档：`docs/architecture/technical-architecture.md`

---

## 1. 背景

当前 review 执行链直接在 `backend/src/review/worker.ts` 中调用 LLM API。这个实现适合 MVP，但对“通用 review 工具”目标存在三个限制：

- 模型只能在代码中固定切换，后台无法稳定配置
- skill 只能退化为 prompt 片段，不能作为真正的执行能力注入
- 模型无法主动拉取更多代码、搜索仓库或运行额外命令

因此，如果后续要支持：

- 后台配置 review 模型
- 后台配置 review skill
- 不同项目使用不同 review 策略
- 深度代码审查模式

则需要把“review 执行器”从当前实现中抽象出来。

---

## 2. 结论

建议演进为：

> 控制面统一，执行面可插拔，API engine 与 sandbox engine 并存

不建议直接把当前系统整体切成“全沙盒”。更稳妥的方向是保留当前 API 模式作为轻量执行器，同时新增 sandbox 模式作为深度执行器。

---

## 3. 目标架构

```mermaid
flowchart TD
    A[Control Plane<br/>当前 backend] --> B[Task Orchestrator]
    B --> C[Review Engine Interface]

    C --> D[API Review Engine]
    C --> E[Sandbox Review Engine]

    D --> F[OpenRouter / 其他 LLM API]

    E --> G[Sandbox Runtime]
    G --> H[git fetch / worktree]
    G --> I[codex / claude code]
    G --> J[lint / typecheck / unit]

    A --> K[(MySQL / OceanBase)]
    B --> K
    C --> K
```

---

## 4. 分层建议

### 4.1 Control Plane

继续由当前后端承担：

- 消息接入
- 任务编排
- 配置管理
- 审计与结果展示
- 项目级规则绑定

### 4.2 Review Engine Interface

新增统一执行接口，例如：

```ts
interface ReviewEngine {
  run(task: ReviewTaskContext, profile: ReviewProfile): Promise<ReviewResult>
}
```

作用：

- 隔离控制面与具体执行器
- 支持同一任务模型接入不同执行模式
- 避免主服务直接依赖某个 agent CLI 或某个 API provider

### 4.3 Execution Runtime

执行层按实现分成两类：

- `api-engine`
  - 直接调用 LLM API
  - 成本低、延迟低、并发高
- `sandbox-engine`
  - 在隔离环境中拉代码、搜索仓库、跑命令、调用 agent
  - 成本高，但能力强

---

## 5. 为什么当前架构不够

当前实现的问题不在于“不能配模型”，而在于“执行能力被写死在 `review/worker.ts`”：

- API provider 写死在代码里
- skill 没有统一抽象，只能表现成 prompt
- review 输入来自 MR diff，不是来自真实仓库工作区
- 无法区分轻量 review 和深度 review

这意味着后台即使新增“模型配置”，也只能做到切换 API model，做不到注入真正可执行的 skill。

---

## 6. Skill 的推荐建模方式

不要直接绑定某个供应商的 skill 文件格式。建议内部统一为 `skill package`。

建议最小结构：

```ts
interface SkillPackage {
  code: string
  name: string
  description?: string
  reviewPrinciples: string[]
  languageRules: Record<string, unknown>
  checkPolicy: {
    lint: 'required' | 'optional' | 'skip'
    typecheck: 'required' | 'optional' | 'skip'
    unit: 'required' | 'optional' | 'skip'
  }
  outputPolicy: {
    requireLineComments: boolean
    requireSummary: boolean
  }
  toolPolicy?: {
    allowRepoSearch?: boolean
    allowShell?: boolean
    allowTests?: boolean
  }
}
```

好处：

- API engine 可把 skill package 转成 prompt / review checklist
- sandbox engine 可把 skill package 转成 agent 上下文、skill 文件或执行策略
- 后台存储层不被 Codex / Claude Code 的私有格式绑死

---

## 7. 推荐的数据模型

建议新增两个核心概念。

### 7.1 `review_profiles`

用于定义项目实际使用的 review 运行配置。

建议字段：

- `id`
- `name`
- `engine_type`：`api` | `sandbox`
- `provider`：如 `openrouter` / `codex` / `claude-code`
- `model`
- `skill_package_id`
- `timeout_seconds`
- `max_cost_usd` 或 token / budget 上限
- `enabled`

### 7.2 `skill_packages`

用于定义 review 规则和执行策略。

建议字段：

- `id`
- `code`
- `name`
- `version`
- `content_json`
- `enabled`

项目与 profile 的绑定可独立建表，例如 `project_review_profiles`。

---

## 8. API Engine 与 Sandbox Engine 对比

### 8.1 API Engine

优点：

- 实现快
- 成本低
- 并发能力好
- 结果更稳定，容易收敛输出格式

缺点：

- skill 只能部分生效
- 无法主动探索全仓上下文
- 对复杂 MR 的审查深度有限

### 8.2 Sandbox Engine

优点：

- 能拉完整代码
- 能跑检查和搜索更多上下文
- skill 可以真正变成执行策略
- 更适合高价值仓库和复杂 MR

缺点：

- 基础设施复杂
- 并发成本高
- 仓库拉取与隔离环境管理有负担
- CLI agent 结果稳定性和可运维性弱于纯 API

---

## 9. Sandbox 方向是否可行

结论：可行，但应作为增强执行器，而不是唯一执行模式。

推荐边界：

- 一个任务对应一个隔离工作目录或容器
- 先用 `git fetch + worktree`，不要每次完整 clone
- 限制最大执行时间、最大仓库大小、最大并发数
- 先支持少量高优先级项目，不要全量切换

这条路线适合做“深度 review”或“高级 profile”，不适合一开始替代所有流量。

---

## 10. 分阶段实施建议

### Phase 1：抽象执行接口

先把当前 `review/worker.ts` 中的直调 API 重构为 `api-engine`。

目标：

- 主流程不变
- 后台可配置 provider / model
- 为后续 sandbox 预留统一接口

### Phase 2：落地 `skill package`

把现有 `rules` 和未来 skill 统一到 `skill package` / `review profile` 体系中。

目标：

- 后台可配置 review profile
- 项目绑定 profile
- API engine 先消费 skill 的 prompt / checklist 部分

### Phase 3：新增 sandbox engine

引入独立 runner 或 worker：

- 准备工作区
- 拉取 MR 上下文
- 执行 agent CLI
- 归一化结果为统一 `ReviewResult`

### Phase 4：资源治理

补齐：

- 并发控制
- 队列优先级
- 成本控制
- 失败重试
- 审计与执行日志

---

## 11. 当前推荐决策

当前最推荐的方向不是“立即全量沙盒化”，而是：

1. 先把 review 执行抽象成可插拔 engine
2. 后台先支持 profile、model、skill package 配置
3. 保留 API engine 作为默认执行器
4. 以 sandbox engine 作为高阶能力逐步引入

这是当前成本、能力和演进风险之间最平衡的路径。
