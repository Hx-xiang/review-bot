# 14-Prompt与Policy版本化

## 定位

Prompt、policy、rubric、skill 行为都会影响 review 质量，必须版本化。

## 必须记录版本

- skill 版本。
- policy 版本。
- prompt 版本。
- schema 版本。
- eval rubric 版本。

## 版本记录位置

每次 execution report 必须记录本次使用的版本。

## 变更原则

- 不用“感觉变好”作为上线依据。
- 重要变更需要 eval replay 对比。
- 版本变化应能回滚。
- Prompt 变更应尽量小而可解释。
