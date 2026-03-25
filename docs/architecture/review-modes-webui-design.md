# API Review 与深度 Review 的 WebUI 设计

- 状态：Proposed
- 类型：产品与交互设计文档
- 最近更新：2026-03-23
- 关联文档：
  - `docs/architecture/review-control-plane-design.md`
  - `docs/architecture/review-engine-phase1.md`

---

## 1. 背景

当前 `webui` 已有三个页面：

- `DashboardPage`
- `TasksPage`
- `SettingsPage`

它们已经覆盖了：

- 任务列表与状态查看
- 基础统计
- 系统级配置

但还没有承接以下对象：

- `skill_packages`
- `review_profiles`
- `project_review_profiles`
- API review / 深度 review 的模式差异

因此后续设计应基于现有页面延伸，而不是完全推翻重做。

---

## 2. 两种 Review 模式的产品定义

### 2.1 API Review

定位：

- 默认模式
- 成本低、并发高、响应快
- 基于 MR metadata + diff + prompt 注入执行

适用场景：

- 普通项目日常 review
- 快速反馈
- 成本敏感场景

前台应暴露的信息：

- engine type = `api`
- provider / model
- skill package
- 运行超时
- 是否单轮 / 多轮 API

### 2.2 深度 Review

定位：

- 增强模式
- 支持完整仓库上下文、额外检查和 agent 执行
- 资源占用更高

适用场景：

- 核心项目
- 高风险 MR
- 需要真实 skill 注入与更深上下文理解

前台应暴露的信息：

- engine type = `sandbox`
- 执行器类型，例如 `codex` / `claude-code`
- skill package
- 工作区策略，如 `git worktree`
- 超时、并发与资源限制

---

## 3. 当前 WebUI 如何承接

### 3.1 DashboardPage

当前已有：

- 任务总数
- 运行中 / 成功 / 失败统计
- 高频项目
- 最近任务

建议增强：

- 新增按 review mode 的任务占比
- 新增 API review 与深度 review 的成功率对比
- 新增平均耗时对比
- 新增“高成本 profile 使用情况”

建议新增指标卡：

- `API Review 任务数`
- `深度 Review 任务数`
- `深度 Review 平均耗时`
- `深度 Review 失败率`

最近任务表建议增加两列：

- `模式`
- `Profile`

---

### 3.2 TasksPage

当前已有：

- 状态筛选
- 项目筛选
- 手动新建任务
- 删除任务

建议增强：

- 增加 `review mode` 筛选：`all | api | deep`
- 增加 `review profile` 筛选
- 列表增加：
  - `模式`
  - `Profile`
  - `Skill Package`
  - `耗时`
- 任务详情弹层或详情页增加：
  - 最终使用的 profile snapshot
  - 最终使用的 skill snapshot
  - API / 深度 review 执行路径说明

手动新建任务建议扩展为：

- 默认使用项目绑定 profile
- 可选手动覆盖成某个 profile

这样可以让运营做对比测试，例如：

- 同一个 MR 用 `api-fast` 跑一次
- 再用 `deep-backend` 跑一次

---

### 3.3 SettingsPage

当前页面更像“系统基础设置”页，仍应保留这个定位，不建议把 profile / skill 直接堆进这里。

建议保留在此页面的内容：

- GitLab 基础地址
- GitLab token / bot identity
- Review 服务默认地址
- 全局 provider 凭证
- 全局默认超时与并发上限

建议不要放在这里的内容：

- 项目级 profile 绑定
- skill package 编辑
- review mode 策略

这些应该拆到独立页面。

---

## 4. 建议新增页面

### 4.1 Profiles 页面

用途：

- 管理 `review_profiles`

列表字段建议：

- 名称
- 模式：`API Review` / `深度 Review`
- provider
- model / runtime
- skill package
- timeout
- enabled

详情页建议区分两种 profile 卡片：

#### API Profile

- provider
- model
- prompt strategy
- 是否多轮

#### Deep Profile

- runtime
- sandbox policy
- worktree strategy
- timeout / resource cap

---

### 4.2 Skill Packages 页面

用途：

- 管理 `skill_packages`

建议编辑区块：

- 基础信息
- review principles
- language rules
- check policy
- output policy
- tool policy

这里最好提供 JSON 编辑和表单编辑双视图：

- 表单视图适合常用字段
- JSON 视图适合高级用户

---

### 4.3 Project Bindings 页面

用途：

- 管理 `project_review_profiles`

建议列表字段：

- projectPath
- 当前生效 profile
- mode
- priority
- enabled

建议支持：

- 绑定多个 profile
- 调整优先级
- 标记默认 profile

---

## 5. 任务详情页建议

当前后台最重要的页面最终会是任务详情，而不仅是任务列表。

任务详情建议分成四个区块：

### 5.1 基本信息

- task id
- projectPath
- MR
- 状态
- 创建时间 / 更新时间 / 耗时

### 5.2 执行配置

- review mode
- review profile
- skill package
- provider / model / runtime
- timeout

### 5.3 Review 结果

- summary
- blocking findings
- suggestions
- checks
- comment publish summary

### 5.4 审计与执行轨迹

- profile 解析
- skill snapshot 固化
- engine 执行开始 / 结束
- API 调用或 sandbox 执行结果

---

## 6. 当前 UI 信息架构建议

基于现有导航，建议演进为：

```text
/dashboard       仪表盘
/tasks           任务列表
/tasks/:id       任务详情
/profiles        Review Profiles
/skills          Skill Packages
/projects        Project Bindings
/settings        系统设置
```

这比把所有配置都塞进 `SettingsPage` 更清晰，也更符合当前对象模型。

---

## 7. API 设计与 WebUI 对应关系

### 7.1 Dashboard

建议新增：

- `GET /admin/api/summary`
  - 增加 `modeStats`
  - 增加 `profileStats`
  - 增加 `averageDurationMsByMode`

### 7.2 Tasks

建议增强：

- `GET /admin/api/tasks`
  - 支持 `mode`
  - 支持 `reviewProfileId`
- `GET /admin/api/tasks/:id/detail`
  - 返回 profile / skill snapshot

### 7.3 Profiles

- `GET /admin/api/review-profiles`
- `GET /admin/api/review-profiles/:id`
- `PUT /admin/api/review-profiles/:id`

### 7.4 Skills

- `GET /admin/api/skill-packages`
- `GET /admin/api/skill-packages/:id`
- `PUT /admin/api/skill-packages/:id`

### 7.5 Projects

- `GET /admin/api/projects/:projectPath/review-profiles`
- `PUT /admin/api/projects/:projectPath/review-profiles/:reviewProfileId/binding`

---

## 8. API Review 与深度 Review 在 UI 上的表现差异

建议在 UI 上显式区分，不要只显示一个抽象的 `engineType`。

推荐文案：

- `API Review`
- `深度 Review`

推荐颜色：

- API Review：冷色、轻量感
- 深度 Review：高对比强调色，提示更高资源与更深入能力

推荐提示语：

- API Review：`基于 MR diff 的快速审查`
- 深度 Review：`基于完整工作区与技能包的增强审查`

---

## 9. 产品策略建议

后台不应让用户直接面对“模型细节”和“执行器细节”的原始组合爆炸。

更合理的方式是：

- 用户主要操作 `Profile`
- `Profile` 内部再绑定 model + skill + mode

也就是说：

- 面向用户暴露的是“策略模板”
- 面向系统内部才是 provider / model / runtime 组合

这样 WebUI 会简单很多。

---

## 10. 推荐落地顺序

### Phase A

先在现有 UI 上补“只读能力”：

- Dashboard 增加 mode / profile 统计
- Tasks 增加 mode / profile 字段

### Phase B

新增配置页：

- Profiles
- Skill Packages
- Project Bindings

### Phase C

新增任务详情页与 snapshot 展示

### Phase D

真正接入深度 Review 执行能力

这样可以保证 UI 与后端演进同步，而不是等 sandbox 全部完成后才回头补后台。
