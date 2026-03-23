# Review 后台控制面设计

- 状态：Proposed
- 类型：功能与接口设计文档
- 最近更新：2026-03-20
- 关联文档：
  - `docs/architecture/review-execution-evolution.md`
  - `docs/architecture/review-engine-phase1.md`

---

## 1. 目标

后台控制面负责让运营或研发管理员完成以下动作：

- 配置 review 模型
- 配置 review skill package
- 将 profile 绑定到项目
- 查看任务执行结果与审计信息
- 逐步区分轻量 review 与深度 review

控制面本身不执行 review，只负责配置、绑定、展示和审计。

---

## 2. 核心对象

### 2.1 Skill Package

表示一组 review 规则与执行策略。

最小字段：

- `code`
- `name`
- `description`
- `version`
- `content`

`content` 建议承载：

- `reviewPrinciples`
- `languageRules`
- `checkPolicy`
- `outputPolicy`
- `toolPolicy`

### 2.2 Review Profile

表示一个可直接执行的 review 配置模板。

最小字段：

- `name`
- `engineType`
- `provider`
- `model`
- `skillPackageId`
- `timeoutSeconds`
- `enabled`

### 2.3 Project Profile Binding

表示某个项目实际生效的 review 策略。

最小字段：

- `projectPath`
- `reviewProfileId`
- `priority`
- `enabled`

---

## 2.4 示例对象

### Skill Package 示例

```json
{
  "code": "general-web-review",
  "name": "General Web Review",
  "description": "通用 Web 项目审查规则",
  "version": 1,
  "content": {
    "reviewPrinciples": [
      "优先识别行为回归和线上风险",
      "优先识别权限、数据一致性和异常处理问题"
    ],
    "languageRules": {
      "typescript": [
        "检查 any 扩散和不安全断言",
        "检查异步错误是否被吞掉"
      ],
      "react": [
        "检查 hooks 依赖和闭包陈旧问题",
        "检查受控状态与副作用竞态"
      ]
    },
    "checkPolicy": {
      "lint": "required",
      "typecheck": "required",
      "unit": "optional"
    },
    "outputPolicy": {
      "requireLineComments": true,
      "requireSummary": true
    },
    "toolPolicy": {
      "allowRepoSearch": false,
      "allowShell": false,
      "allowTests": false
    }
  }
}
```

### Review Profile 示例

```json
{
  "name": "default-api-fast",
  "engineType": "api",
  "provider": "openrouter",
  "model": "anthropic/claude-sonnet-4",
  "skillPackageId": "skill_pkg_general_web",
  "timeoutSeconds": 180,
  "enabled": true
}
```

### Project Binding 示例

```json
{
  "projectPath": "shulex-fe/review-bot",
  "reviewProfileId": "profile_default_api_fast",
  "priority": 100,
  "enabled": true
}
```

---

## 3. 后台功能模块

### 3.1 Skill Package 管理

功能：

- 列表
- 详情
- 创建 / 更新
- 启用 / 禁用
- 查看版本

约束：

- `code` 全局唯一
- `content` 必须是结构化 JSON
- 变更时建议保留版本号

### 3.2 Review Profile 管理

功能：

- 列表
- 详情
- 创建 / 更新
- 启用 / 禁用
- 选择 engine type / provider / model / skill package

约束：

- `engineType=api` 时必须可映射到已支持 provider
- `engineType=sandbox` 时可先允许创建，但 Phase 1 可限制不可执行

### 3.3 项目绑定管理

功能：

- 查看某项目当前生效 profile
- 调整优先级
- 启用 / 禁用绑定

约束：

- 同一项目可有多个绑定
- 当前执行时只取最高优先级且启用的一个

### 3.4 任务与审计查看

功能：

- 查看任务列表
- 查看任务详情
- 查看审计时间线
- 查看任务最终使用的 profile / skill 快照

---

## 4. 推荐 API

建议在当前 `routes.ts` 基础上新增一组控制面 API。

### 4.1 Skill Package

- `GET /skill-packages`
- `GET /skill-packages/:id`
- `PUT /skill-packages/:id`

可选扩展：

- `POST /skill-packages/validate`

用于在落库前验证 `content` 结构是否符合约束。

### 4.2 Review Profile

- `GET /review-profiles`
- `GET /review-profiles/:id`
- `PUT /review-profiles/:id`

可选扩展：

- `POST /review-profiles/:id/dry-run`

用于验证 profile 是否能成功解析出可执行配置。

### 4.3 项目绑定

- `GET /projects/:projectPath/review-profiles`
- `PUT /projects/:projectPath/review-profiles/:reviewProfileId/binding`

### 4.4 任务视图增强

当前已有：

- `GET /tasks`
- `GET /tasks/:id/detail`
- `GET /tasks/:taskId/audit`

后续建议在 detail 中补充：

- 生效 `reviewProfile`
- 生效 `skillPackage`
- profile / skill snapshot

---

## 4.5 推荐响应结构

### `GET /review-profiles/:id`

```json
{
  "profile": {
    "id": "profile_default_api_fast",
    "name": "default-api-fast",
    "engineType": "api",
    "provider": "openrouter",
    "model": "anthropic/claude-sonnet-4",
    "skillPackageId": "skill_pkg_general_web",
    "timeoutSeconds": 180,
    "enabled": true
  },
  "skillPackage": {
    "id": "skill_pkg_general_web",
    "code": "general-web-review",
    "version": 1
  }
}
```

### `GET /projects/:projectPath/review-profiles`

```json
{
  "items": [
    {
      "projectPath": "shulex-fe/review-bot",
      "priority": 100,
      "enabled": true,
      "profile": {
        "id": "profile_default_api_fast",
        "name": "default-api-fast",
        "engineType": "api",
        "provider": "openrouter",
        "model": "anthropic/claude-sonnet-4"
      }
    }
  ]
}
```

---

## 5. 后台页面建议

最小后台可以先做 4 个页面。

### 5.1 Profiles

展示：

- profile 名称
- engine type
- provider / model
- skill package
- timeout
- enabled 状态

### 5.2 Skill Packages

展示：

- 名称 / code / version
- 主要 review 原则
- 检查策略
- 工具策略
- enabled 状态

### 5.3 Project Bindings

展示：

- projectPath
- 当前生效 profile
- 备选 profile
- priority

### 5.4 Tasks

展示：

- task 状态
- projectPath
- MR
- profile
- engine type
- 结果摘要

---

## 6. 配置生效链路

推荐执行流如下：

```text
后台保存 skill package
  -> 后台保存 review profile
  -> 项目绑定 profile
  -> 新任务创建
  -> worker 根据 projectPath 解析生效 profile
  -> engine 加载 profile + skill package
  -> 执行 review
  -> 任务结果记录 profile / skill snapshot
```

重点是：

- 任务执行时必须固化快照
- 不能因为后台后来改了 profile，导致历史任务结果不可追溯

---

## 6.1 API Prompt 注入方式

在 `api-engine` 下，`skill package` 不会作为真正 agent skill 执行，而是转译为 prompt 片段。

建议拼装顺序：

1. 固定 system instruction
2. profile 中的模型与输出要求
3. skill package 中的 `reviewPrinciples`
4. skill package 中的 `languageRules`
5. skill package 中的 `checkPolicy`
6. MR 元数据与 diff

示意：

```text
你是资深代码评审工程师。

审查原则：
- 优先识别行为回归
- 优先识别权限和数据一致性问题

语言规则：
- TypeScript: 检查 any 扩散和不安全断言
- React: 检查 hooks 依赖和闭包陈旧问题

检查策略：
- lint: required
- typecheck: required
- unit: optional

输出要求：
- 生成 summary
- 尽量提供可挂行的 findings
```

API 模式下，这种注入能影响：

- 审查重点
- 输出格式
- 风险偏好
- 语言/框架侧 checklist

但不能影响：

- 模型主动搜索仓库
- 主动执行命令
- 主动读取未提供文件

---

## 6.2 多轮 API 调用支持

支持，但要由后端显式编排。

推荐两种模式：

### 模式 A：两轮

1. 第一轮提取 raw findings
2. 第二轮做去重、分级、格式化

### 模式 B：按文件分批

1. 先按高风险文件分组
2. 每组单独调用模型
3. 最后汇总为统一 `ReviewResult`

这类多轮调用仍然属于 API orchestration，不等价于 sandbox agent。它可以提高质量，但不能替代真实工作区执行能力。

---

## 7. 快照策略

建议新增两类快照。

### 7.1 Task Review Profile Snapshot

在任务进入执行前，保存：

- `reviewProfileId`
- `engineType`
- `provider`
- `model`
- `timeoutSeconds`
- 关键配置快照

### 7.2 Task Skill Package Snapshot

在任务进入执行前，保存：

- `skillPackageId`
- `version`
- `contentJson`

当前已有 `task_rule_snapshots`，后续可以平移或并存，但对于 profile 建议单独建快照，不和 rule snapshot 混用。

---

## 8. 权限建议

后台至少区分两类角色：

- `viewer`
  - 查看任务、审计、profile、skill package
- `operator`
  - 修改 profile、skill package、项目绑定

Phase 1 可以先不做复杂 RBAC，但接口层最好预留角色边界。

---

## 9. 风险点

### 9.1 配置复杂度上升

profile、skill、binding 三层模型容易让使用者困惑。

控制方式：

- 后台文案明确区分“规则”和“执行器”
- 默认模板尽量少
- 项目默认只允许一个生效 profile

### 9.2 profile 改动影响线上任务

控制方式：

- 运行中的任务不读取最新配置，只读取快照
- 新配置只影响新建任务

### 9.3 sandbox 配置提前暴露

Phase 1 可允许录入 `sandbox` profile，但 UI 上应明确标记为“未启用执行”或“实验能力”。

---

## 10. 推荐实施顺序

1. 先补后端数据模型和 API
2. 再补 worker 中的 profile 解析逻辑
3. 再做后台页面
4. 最后接入 sandbox engine

这样可以先让配置面稳定，再让执行面逐步跟上。
