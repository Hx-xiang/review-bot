# 005-Trace-First

## 状态

已接受。

## 背景

AI review 行为如果不可追踪，就无法 debug、回放、评估和学习。

## 决策

每次 execution 必须生成 trace。

Trace 至少记录：

- 输入目标。
- policy、skill、prompt 版本。
- 上下文召回路径。
- finding 生成摘要。
- policy 决策。
- guardrail 决策。
- 发布结果。
- 成本和耗时。

## 影响

Trace 是一等产物，不是可选日志。
