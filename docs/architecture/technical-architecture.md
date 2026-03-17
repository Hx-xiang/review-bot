# OpenClaw Review Bot 技术架构文档

- 状态：Active
- 类型：长期维护文档
- 最近更新：2026-03-17
- 适用范围：`openclaw-review` 仓库

---

## 1. 文档目标与维护原则

本文档是 review-bot 项目的一级技术架构文档，用于同时服务两个目标：

1. **统一认知**：说明当前系统的核心职责、技术分层、模块边界与关键数据流。
2. **指导演进**：作为后续模块划分、目录调整、职责收敛与重构决策的基线文档。

### 1.1 何时必须更新

出现以下任一情况时，应同步更新本文档：

- 新增或删除核心模块
- 模块职责发生明显变化
- 外部依赖或接入链路变化
- 核心数据流变化
- 目录结构发生架构级调整
- 持久化模型或运行模型发生变化

### 1.2 本文档记录什么

本文档主要记录：

- 系统边界
- 技术分层
- 模块职责与依赖方向
- 核心数据流
- 当前耦合点与问题
- 目标模块划分基线
- 架构演进路径

### 1.3 本文档不记录什么

本文档不承担以下内容：

- 单个 API 的字段级细节
- 临时调试记录
- 某次 feature 的实现笔记
- 与架构无关的部署命令清单

这些内容应分别沉淀到 runbook、API 文档、设计稿或任务文档中。

---

## 2. 系统概览

### 2.1 系统职责

OpenClaw Review Bot 是一个面向 GitLab Merge Request 的自动化评审系统。当前核心职责包括：

- 接收钉钉 / OpenClaw 渠道中的 review 指令
- 解析 MR 地址并创建评审任务
- 基于 GitLab API 获取 MR 元数据与变更
- 触发 AI 评审与基础检查流程
- 存储任务、审计、规则与规则快照数据
- 通过消息渠道返回评审结果
- 对外提供任务、规则、审计等管理查询接口

### 2.2 外部依赖

当前系统直接依赖以下外部系统：

- **OpenClaw**：消息接入、消息发送、渠道能力承接
- **GitLab**：MR 元信息、Diff、评论回写
- **DingTalk**：用户命令来源与结果通知目标
- **OceanBase / MySQL**：主持久化存储
- **OpenRouter / LLM Provider**：AI 评审生成

### 2.3 系统总览

```text
DingTalk / OpenClaw Message
          |
          v
     HTTP Routes / Message Handler
          |
          v
   Application Services / Task Orchestration
          |
          +-------------------+
          |                   |
          v                   v
     Review Execution     Rule / Audit / Query
          |                   |
          v                   v
 GitLab / AI / Checks      Repositories
          \                   /
           \                 /
            v               v
             MySQL / OceanBase
```

### 2.4 当前仓库布局

```text
backend/   后端服务主代码
webui/     未来管理界面
docs/      面向人的文档
ai-docs/   AI 协作/交接文档
```

当前架构重点仍然集中在 `backend/`。

---

## 3. 当前技术分层

基于当前代码实现，系统可以划分为五层。

### 3.1 接入层（Interface Layer）

负责接收外部输入并输出标准响应，不承载重业务决策。

当前主要包括：

- `backend/src/routes.ts`
- `backend/src/handler.ts`
- `backend/src/notifications/senderContext.ts`

职责：

- 接收 HTTP 请求或消息请求
- 解析请求参数
- 将参数转换为内部输入对象
- 调用应用服务或编排逻辑
- 返回同步响应

当前问题：

- `handler.ts` 仍然承担了较多任务编排逻辑
- `routes.ts` 中已经存在模块级 service 直接拼装的情况，后续应进一步统一到 application/usecase 层

### 3.2 应用层（Application Layer）

负责用例编排、任务协调、读写流程组织与业务入口收敛。

当前主要包括：

- `backend/src/modules/tasks/service.ts`
- `backend/src/modules/rules/service.ts`
- `backend/src/modules/audit/service.ts`
- `backend/src/modules/*/dto.ts`
- `backend/src/worker-runner.ts`（当前部分承担应用编排职责）

职责：

- 编排用例流程
- 协调 repository / 外部 client / review 执行器
- 负责读写路径的输入输出结构
- 保持对 HTTP、DB、第三方 SDK 的弱感知

当前问题：

- review 相关用例还没有形成统一 application service
- worker-runner、handler、review/worker 之间的职责仍有交叉

### 3.3 领域能力层（Domain Capability Layer）

负责表达“评审”这件事本身的核心业务能力，不处理接入协议与持久化细节。

当前主要包括：

- `backend/src/review/buildPrompt.ts`
- `backend/src/review/runChecks.ts`
- `backend/src/review/worker.ts`

职责：

- 构建评审输入
- 执行基础检查
- 汇总 AI 评审结果
- 形成评审输出结果结构

当前问题：

- `review/worker.ts` 同时承担了编排、调用外部 AI、处理 GitLab 评论回写的多重职责
- 领域逻辑与基础设施能力尚未充分解耦

### 3.4 基础设施层（Infrastructure Layer）

负责所有外部系统适配与技术实现细节。

当前主要包括：

- `backend/src/gitlab/client.ts`
- `backend/src/notifications/notifier.ts`
- `backend/src/store/*`
- `backend/src/config.ts`
- `backend/src/server.ts`（运行时承载）

职责：

- GitLab API 访问
- DB 连接与 Repository 实现
- 通知发送
- 配置加载
- Fastify 服务实例搭建

当前问题：

- notifier 当前通过 `spawnSync(openclaw ...)` 调 CLI，属于可运行但不够稳定的 adapter 形式
- store 层已经出现 sqlite / memory / drizzle / mysql 多实现并存，需要明确“生产实现”和“测试实现”的边界

### 3.5 启动与装配层（Bootstrap / Composition Layer）

负责实例化配置、依赖注入与进程启动。

当前主要包括：

- `backend/src/bootstrap.ts`
- `backend/src/index.ts`

职责：

- 构建应用所需依赖
- 装配 repo / client / notifier / config
- 启动 HTTP 服务与 worker runner

这一层目前比较清晰，是后续保持稳定的基础。

---

## 4. 当前模块盘点

### 4.1 Message / Task Trigger 模块

相关文件：

- `handler.ts`
- `dingtalk/parseCommand.ts`
- `notifications/senderContext.ts`

职责：

- 解析消息命令
- 将 review / status 命令转为内部动作
- 处理幂等键生成前的 MR 信息准备
- 创建任务或返回任务状态

现状判断：

- 已形成一个独立能力入口
- 但其任务创建与去重判断仍然耦合在 `handleMessage()` 内

### 4.2 Review Execution 模块

相关文件：

- `review/buildPrompt.ts`
- `review/runChecks.ts`
- `review/worker.ts`
- `worker-runner.ts`

职责：

- 拉取 MR 数据
- 运行本地检查
- 组装提示词
- 调用 AI
- 聚合评审结果
- 写回 GitLab 评论（可选）
- 通知消息发送

现状判断：

- 这是当前最核心、也最值得继续拆分的模块
- 其内部已自然形成多个子能力，但还没有被正式定义

### 4.3 Rule Management 模块

相关文件：

- `modules/rules/dto.ts`
- `modules/rules/service.ts`
- `store/schema.ts` 中 `rules` / `projectRuleBindings` / `taskRuleSnapshots`

职责：

- 管理规则模板
- 管理项目与规则绑定关系
- 为任务创建时生成规则快照

现状判断：

- 模型已经初具雏形
- 但规则如何参与评审流程，当前还未完全进入主执行链

### 4.4 Audit 模块

相关文件：

- `modules/audit/dto.ts`
- `modules/audit/service.ts`
- `store` 中 `auditRepo`

职责：

- 记录任务事件轨迹
- 提供任务审计查询

现状判断：

- 已具备基础查询能力
- 事件模型还比较轻，后续可以继续扩展事件类型规范

### 4.5 Query / Console 模块

相关文件：

- `modules/tasks/*`
- `modules/rules/*`
- `modules/audit/*`
- `routes.ts`

职责：

- 为未来 web 管理台提供数据查询与管理接口

现状判断：

- 当前更像“管理接口集合”，还没有形成独立 console bounded context

### 4.6 Store 模块

相关文件：

- `store/types.ts`
- `store/drizzle.ts`
- `store/mysql.ts`
- `store/memory.ts`
- `store/schema.ts`

职责：

- 定义仓储接口
- 提供数据持久化实现
- 沉淀任务、规则、审计、快照模型

现状判断：

- 已经是目前最清晰的基础模块之一
- 适合作为后续应用层与基础设施层解耦的锚点

### 4.7 Integration 模块

相关文件：

- `gitlab/client.ts`
- `notifications/notifier.ts`

职责：

- 统一接入外部平台能力

现状判断：

- GitLab adapter 较清晰
- Notification adapter 还需演进为更稳定的 provider 抽象

---

## 5. 核心数据流

### 5.1 Review 命令流

```text
/message
  -> handler.parseCommand
  -> parse MR URL
  -> GitLabClient.getMergeRequest
  -> build idempotency key
  -> TaskRepo.findByKey / createTask
  -> worker-runner 轮询取任务
  -> runReview
  -> TaskRepo.updateStatus(success|failed)
  -> notifier.send
```

### 5.2 Status 查询流

```text
/message
  -> handler.parseCommand(status)
  -> TaskRepo.getTask
  -> 返回任务状态文本
```

### 5.3 管理查询流

```text
HTTP Route
  -> DTO parse
  -> module service
  -> repository query
  -> response json
```

### 5.4 规则快照生成流

```text
TaskRepo.createTask
  -> query project rule bindings
  -> query enabled rules
  -> write task_rule_snapshots
  -> record audit event
```

---

## 6. 当前问题与耦合点

### 6.1 `handler.ts` 仍偏重

`handler.ts` 当前不仅负责命令解析，还承担：

- MR URL 解析
- GitLab 拉取 headSha
- 幂等键构造
- 失败任务重试策略
- 任务创建决策

这说明“消息接入”和“任务创建用例”尚未完全分离。

### 6.2 `worker-runner.ts` 过于直接驱动领域执行

当前 worker-runner 直接：

- 取队列
- 解析 task 中的 MR URL
- 调 `runReview`
- 改任务状态
- 发通知

说明还缺少一个清晰的 **ReviewTaskApplicationService / ExecuteReviewUseCase** 作为统一调度入口。

### 6.3 `review/worker.ts` 职责过宽

当前这个文件同时负责：

- GitLab 数据获取
- 检查执行
- Prompt 生成
- AI 调用
- 结果归一化
- GitLab 评论回写

后续应拆成更稳定的子能力：

- review material loader
- check executor
- prompt builder
- ai reviewer
- result normalizer
- gitlab comment publisher

### 6.4 路由层正在直接拼装 service

`routes.ts` 当前直接组合多个 module service，是合理的过渡态，但如果继续增长，会造成：

- 路由文件膨胀
- 横向用例逻辑重复
- HTTP 与应用编排耦合变重

### 6.5 Rule 模型已存在，但未完全纳入评审主链路

当前规则、项目绑定、任务快照已经成型，但还缺：

- 规则如何影响 Prompt
- 规则如何参与评审策略选择
- 规则版本演进与兼容约束

---

## 7. 目标模块划分基线

本节定义后续模块划分的参考边界。这里的“模块”首先是职责单元，其次才是目录单元。

### 7.1 推荐模块清单

后端建议稳定为以下模块：

1. **message-ingress**
   - 负责外部消息接收与命令解析
2. **task-orchestration**
   - 负责任务创建、幂等、状态流转、重试策略
3. **review-engine**
   - 负责评审主流程编排
4. **review-rules**
   - 负责规则管理、项目绑定、规则快照
5. **audit-trail**
   - 负责任务事件记录与查询
6. **notification**
   - 负责通知策略与渠道适配
7. **integration-gitlab**
   - 负责 GitLab 访问与评论回写
8. **management-query**
   - 负责管理后台查询接口
9. **persistence**
   - 负责仓储接口与实现
10. **bootstrap**
    - 负责依赖注入与进程启动

### 7.2 模块依赖方向

推荐依赖方向如下：

```text
interface -> application -> domain -> infrastructure
                   \            /
                    \-> repository abstraction
```

具体规则：

- 接入层不能直接写 SQL 或直接拼第三方请求
- 领域层不感知 HTTP/Fastify
- 应用层依赖仓储接口，不依赖具体 DB 实现
- 外部系统调用必须通过 integration / adapter 层进入
- 通知发送必须经过 notification 模块统一出口

### 7.3 模块职责边界

#### message-ingress
只解决“收到什么命令”和“转成什么用例输入”，不负责核心业务编排。

#### task-orchestration
是任务生命周期的唯一 owner，负责：

- 幂等
- 创建
- 状态切换
- 重试
- 对任务上下文建模

#### review-engine
是“如何完成一次评审”的唯一 owner，负责：

- 准备评审材料
- 执行 checks
- 合成 prompt
- 调 AI
- 组装结果
- 触发评论回写

#### review-rules
是所有规则定义与绑定关系的唯一 owner，不能把规则解释逻辑散落到 handler / route / worker 中。

#### management-query
只做管理视图与查询聚合，不反向入侵主交易链路。

---

## 8. 建议目录演进

### 8.1 当前 backend 目录特征

当前目录已经呈现出一种“半模块化、半按技术类型分组”的状态：

- `modules/*` 是查询与管理能力
- `review/*` 是主业务能力
- `store/*` 是持久化
- `notifications/*` 与 `gitlab/*` 是 adapter
- `handler.ts`、`worker-runner.ts` 仍处于根目录过渡态

### 8.2 目标目录建议

建议逐步演进为如下结构：

```text
backend/src/
  app/
    message/
    task/
    review/
    rules/
    audit/
    query/
  domain/
    review/
    task/
    rules/
  infra/
    db/
    repo/
    gitlab/
    notification/
    ai/
  interfaces/
    http/
    message/
    worker/
  bootstrap/
```

或者保持更轻量的模块风格：

```text
backend/src/
  modules/
    message-ingress/
    task-orchestration/
    review-engine/
    review-rules/
    audit-trail/
    management-query/
  integrations/
    gitlab/
    notification/
    ai/
  persistence/
  bootstrap/
```

如果以当前代码成本考虑，第二种会更容易平滑迁移。

### 8.3 推荐迁移顺序

1. 先把 `handler.ts` 中的任务创建逻辑抽到 `task-orchestration`
2. 再把 `worker-runner.ts` 收敛成调用单一 review usecase
3. 再把 `review/worker.ts` 内部分解成多个子能力
4. 最后把 `routes.ts` 中的管理接口汇总到更明确的 query 模块

---

## 9. 架构约束

后续重构过程中建议长期遵守以下约束。

### 9.1 DTO 与领域模型分离

- HTTP / Message 输入输出结构属于 DTO
- 评审、任务、规则的内部结构属于领域模型
- 不要让 route body 直接进入 repo

### 9.2 Application Service 是编排唯一入口

- handler 不直接拼 repo + client + retry 逻辑
- worker-runner 不直接拼完整 review 流程
- route 不直接承担跨模块编排

### 9.3 Repository 负责持久化，不负责业务策略

- 仓储可负责快照落库
- 但不应承接过多“为什么这样做”的业务解释
- 复杂业务策略应回到 application / domain

### 9.4 外部平台访问必须集中

- GitLab 调用集中在 gitlab adapter
- AI 调用集中在 ai adapter
- OpenClaw / DingTalk 发送集中在 notification adapter

### 9.5 管理查询与主执行链解耦

- web 管理台接口应服务查询与配置
- 不直接穿透主 review execution 内部实现

---

## 10. 分阶段演进建议

### Phase 1：固化任务编排边界

目标：先把“任务创建”和“任务执行”从接入层里抽出来。

建议动作：

- 新增 `CreateReviewTaskUseCase`
- 新增 `GetTaskStatusUseCase`
- 让 `handler.ts` 只负责解析和调用用例

### Phase 2：固化 review-engine 内部子能力

目标：让评审链可维护、可插拔、可测试。

建议动作：

- 拆分 review material loading
- 拆分 checks execution
- 拆分 prompt assembly
- 拆分 ai review provider
- 拆分 gitlab comment publish

### Phase 3：固化规则体系进入评审主链

目标：让规则不只是“可配置数据”，而是评审流程的一部分。

建议动作：

- 定义规则输入模型
- 将 task snapshot 注入 review prompt building
- 区分全局规则、项目规则、任务快照规则

### Phase 4：形成管理后台清晰边界

目标：让 webui / query API 成为独立能力面。

建议动作：

- 明确 console query service
- 区分读模型和写模型
- 为任务、规则、审计提供稳定查询 DTO

---

## 11. 当前结论

基于当前代码状态，可以得出以下结论：

1. 当前重构已经初步建立了分层雏形，方向是正确的。
2. `store`、`modules/*`、`review/*` 已经构成后续模块化的基础。
3. 下一步最重要的不是继续堆功能，而是先明确：
   - 谁负责任务编排
   - 谁负责评审执行
   - 谁负责规则注入
   - 谁负责管理查询
4. 后续模块划分应优先围绕职责边界展开，而不是先围绕文件夹名字展开。

---

## 12. 后续相关文档建议

建议在 `docs/architecture/` 下继续维护以下子文档：

- `module-boundaries.md`：模块边界与职责矩阵
- `review-execution-flow.md`：评审执行详细链路
- `data-model.md`：任务/规则/审计/快照数据模型
- `integration-boundaries.md`：GitLab / OpenClaw / AI provider 接入边界

本文档作为总纲，不替代这些子文档。
