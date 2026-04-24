---
name: safe-fix
description: 为高置信、低范围、低风险 finding 生成修复建议或 patch。
---

# Safe Fix

## 目标

生成可审查、低风险、可验证的修复建议。

## 适用条件

- finding 高置信。
- 修复范围局部。
- 不需要重构架构。
- 有明确验证路径。

## 输出

- 文本建议。
- unified diff patch。
- GitHub suggested change。

## 禁止

- 不自动提交 commit。
- 不生成大范围重构。
- 不绕过验证计划。
