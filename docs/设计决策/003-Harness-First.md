# 003-Harness-First

## 状态

已接受。

## 背景

普通 review bot 容易退化成单个 prompt 加 GitHub API，难以控制上下文、噪音、评估和学习。

## 决策

系统核心是一等的 `Execution Harness`。

一次 review 不是一次模型调用，而是完整生命周期：

1. 接收触发。
2. 创建 execution。
3. 加载版本化 policy、skill、prompt。
4. 召回上下文。
5. 生成 finding。
6. policy 降噪。
7. guardrail 校验。
8. 发布评论或 fix proposal。
9. 写入 trace 和 report。
10. 进入 eval 和 learning。

## 影响

所有模块都围绕 `Execution` 设计。禁止绕过 harness 直接发布评论。
