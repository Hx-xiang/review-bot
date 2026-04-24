# AGENTS.md

本文件是 agent 进入本项目后的导航入口和最高工作约束索引。

它不承载全部经验。人工确认后的学习结果应写入对应的 `docs/`、`memory/`、`eval/` 或 `skills/` 目录。只有改变全局工作方式的规则，才应更新本文件。

## 项目定位

本项目是一个 GitHub PR Review Harness Engine。

目标是对 GitHub PR 执行低噪音、基于上下文、可解释、可评估、可修复的增量 review。

## 顶级原则

1. 标准优先：优先参考市面主流、可靠、已验证方案，不自造不必要体系。
2. 可持续 Vibe Coding：所有重要规则、边界、流程必须写入仓库，方便后续 agent 接力。
3. Harness First：系统核心是一等的 `Execution`，不是单次 prompt。
4. Trace First：所有关键决策必须可追踪、可回放。
5. Guardrails 优先：发布评论、生成修复、写入记忆前必须经过校验。
6. 可审计学习：学习结果先进入候选区，人工确认后才归档或生效。
7. 中文优先：长期文档和目录命名优先中文。

## 必读顺序

1. `README.md`
2. `docs/00-项目原则.md`
3. `docs/01-产品需求.md`
4. `docs/02-系统规格.md`
5. `docs/03-架构设计.md`
6. `docs/04-执行流程.md`
7. 任务相关目录中的说明文件

## 信息路由

- 产品目标、用户价值、范围：读写 `docs/01-产品需求.md`
- 系统对象、模块契约：读写 `docs/02-系统规格.md`
- 架构取舍：读写 `docs/03-架构设计.md` 和 `docs/设计决策/`
- 执行链路：读写 `docs/04-执行流程.md`
- 目录规范：读写 `docs/05-目录约定.md`
- AI 行为质量评估：读写 `docs/06-评估体系.md` 和 `eval/`
- 学习、记忆、知识沉淀：读写 `docs/07-学习系统.md` 和 `memory/`
- Wiki 式知识沉淀：读写 `docs/21-Wiki式知识沉淀.md` 和 `memory/wiki/`
- Skill 规范：读写 `docs/08-技能体系.md` 和 `skills/`
- Trace、Guardrails、Hooks、命令协议：读写 `docs/10-*` 到 `docs/14-*`
- 安全、权限、secret、数据边界：读写 `docs/15-安全权限与数据边界.md`
- 配置层级、allow/deny、运行模式：读写 `docs/16-配置层级与运行模式.md`
- 幂等、重试、并发、取消、rate limit：读写 `docs/17-执行可靠性.md`
- 上下文预算、来源追踪、证据链：读写 `docs/18-上下文预算与来源追踪.md`
- 审计、人工评价、学习闭环：读写 `docs/19-审计评价与学习闭环.md`

## 开发流程

1. 先确认任务属于产品、架构、文档、代码、评估、学习还是 skill。
2. 读取对应文档，不要只依赖聊天上下文。
3. 重要改动先更新或补充文档，再实现。
4. 代码改动必须保持模块小、接口清晰、职责单一。
5. 新对象或跨模块接口必须优先补 schema 或测试。
6. 完成前必须运行可用的验证命令，并说明验证结果。
7. 按小任务推进；每个小任务完成、验证通过后单独提交。
8. 实现代码优先使用 TypeScript，除非现有工具链或明确约束要求其他语言。

## 学习结果归档规则

- 未确认经验写入 `memory/candidates/`。
- 仓库级经验写入 `memory/repo/`。
- 组织或团队级经验写入 `memory/org/`。
- skill 相关经验写入 `memory/skills/`。
- policy 相关经验写入 `memory/policies/`。
- eval 标注规则写入 `eval/rubrics/`。
- 只有全局、长期、稳定的 agent 工作规则才允许提议更新本文件。

## 禁止事项

- 不要把未经确认的学习结果写入 `AGENTS.md`。
- 不要把 wiki 页面当作事实源；事实源仍然是 `ExecutionReport`、trace、`FeedbackEvent` 和 `EvalLabel`。
- 不要让定时任务自动修改线上 policy、skill 或最高规则。
- 不要把全仓库无差别塞给模型。
- 不要在证据不足时发布评论。
- 不要把 `Finding` 和 `ReviewComment` 合并成一个对象。
- 不要绕过 `ExecutionReport`、trace 或 eval 记录。
- 不要把人工反馈写成散落的自然语言结论；必须绑定对象 ID 并进入 `FeedbackEvent` 或 `EvalLabel`。
- 不要把 secret、token、private key 写入 trace、memory、eval、examples 或文档。
- 不要用 PR 评论命令放宽 managed、deny、guardrail 或安全配置。

## 验证要求

文档改动至少检查文件结构和 git 状态。

代码改动必须增加或更新对应测试。涉及 AI 行为的改动还应补充 eval 样例或评估说明。

小任务完成后必须提交，提交信息应能说明该小任务的交付内容。

## 提交信息

提交信息使用 Conventional Commit 风格前缀，具体描述使用中文。

示例：

- `docs: 定义提交信息中文规则`
- `schemas: 补齐运行时对象契约`
- `test: 增加 schema 校验测试`
