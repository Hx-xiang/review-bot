# GitHub PR Review Harness Engine

本项目目标是构建一个 GitHub-only 的 PR Review Harness Engine。

它不是普通的“自动评论机器人”，而是一个可控、可解释、可评估、可持续 vibe coding 的审查编排系统。

## 顶级原则

1. 标准优先：优先采用主流、流行、已验证的方案或事实标准。
2. 兼容优先：能兼容已有生态就兼容，不能兼容时只做薄适配。
3. 可持续 Vibe Coding：仓库必须天然适合 AI 长期接力开发、维护、扩展和复盘。
4. 中文优先：长期文档、目录名、规则说明优先使用中文。
5. Trace First：每次执行必须能追踪、解释、回放。
6. Guardrails 优先：评论、修复、记忆写入前必须经过边界校验。
7. 可审计学习：学习系统只生成候选知识，关键升级必须人工确认。

## 第一版范围

- 只接入 GitHub。
- 只处理 PR 增量 diff review。
- Review 基于仓库上下文，但上下文必须按需召回。
- 输出 GitHub review comment、summary、fix proposal 和 execution report。
- 从第一天保留 eval、memory、trace、schemas 和 examples。

## 必读顺序

1. `AGENTS.md`
2. `docs/00-项目原则.md`
3. `docs/01-产品需求.md`
4. `docs/02-系统规格.md`
5. `docs/03-架构设计.md`
6. `docs/04-执行流程.md`

## 当前状态

当前仓库处于设计和骨架阶段。优先沉淀稳定文档、结构契约和执行边界，再进入代码实现。
