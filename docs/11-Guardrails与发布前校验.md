# 11-Guardrails与发布前校验

## 定位

Guardrails 是发布前最后一道安全和质量闸门。

## Output Guardrail

检查项：

- 评论是否有证据。
- 评论是否具体可操作。
- 评论是否低价值或重复。
- 评论是否超预算。
- 评论是否引用有效文件和行号。
- 评论是否包含敏感信息。
- fix proposal 是否风险过高。

## Memory Guardrail

检查项：

- 是否已经人工确认。
- 是否写入正确作用域。
- 是否不应升级为全局规则。
- 是否可以被未来 agent 理解。

## 原则

- Guardrail 失败时默认不发布。
- 失败原因必须进入 execution report。
- 安全、secret 和数据脱敏边界见 `docs/15-安全权限与数据边界.md`。
