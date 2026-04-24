# 12-Hook机制

## 定位

Hook 用于在 harness 的关键节点插入确定性逻辑。

## 初始 Hook 点

- `BeforeExecutionStart`
- `BeforeContextRetrieval`
- `AfterContextRetrieval`
- `AfterFindingGenerated`
- `BeforePublishComment`
- `AfterExecutionFinished`
- `BeforeMemoryWrite`

## 使用场景

- 记录 trace。
- 执行 repo 级规则。
- 注入额外上下文。
- 阻止不安全输出。
- 生成学习候选。

## 原则

- Hook 不应隐藏核心业务逻辑。
- Hook 执行结果必须可追踪。
- Hook 失败策略必须明确。
