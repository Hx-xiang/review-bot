# 006-Guardrails优先

## 状态

已接受。

## 背景

噪音控制和安全边界不能只依赖 prompt。

## 决策

发布评论、生成 fix proposal、写入 memory 前必须经过 guardrail。

## 影响

Guardrail 失败时默认不发布或不写入。失败原因进入 execution report，用于 eval 和 learning。
