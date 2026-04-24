# 10-Trace与可观测性

## 定位

Trace 是每次 execution 的可解释记录。

它服务于：

- debug。
- replay。
- eval。
- 成本分析。
- 人工复盘。
- 学习系统提炼。

## 必须记录

- execution id。
- 触发来源。
- policy、skill、prompt 版本。
- 上下文召回路径。
- 模型调用摘要。
- 工具调用摘要。
- finding 生成过程。
- policy 决策。
- guardrail 决策。
- 发布结果。
- 成本、耗时、token。
- 人工反馈和学习候选的关联事件。

## 原则

- Trace 不等于普通日志。
- Trace 必须能还原关键决策链。
- Trace 中不能泄露不应持久化的敏感内容。
- Trace event 的结构契约见 `schemas/trace-event.schema.json`。
- Execution 失败、重试、取消和 rate limit 事件必须按 `docs/17-执行可靠性.md` 记录。
- 上下文召回必须按 `docs/18-上下文预算与来源追踪.md` 记录 retrieval trace。
