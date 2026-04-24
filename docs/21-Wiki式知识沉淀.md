# 21-Wiki式知识沉淀

## 定位

本文定义如何把 Karpathy 的 LLM Wiki 思路应用到本项目的学习系统中。

核心思想：

- 原始来源不可变。
- Wiki 是提炼层。
- Schema 和 `AGENTS.md` 约束 agent 如何维护 wiki。
- Wiki 通过 `index.md` 和 `log.md` 保持可导航、可审计、可持续演进。

本项目的 wiki 不替代 `ExecutionReport`、trace、`FeedbackEvent` 或 `EvalLabel`。这些 raw sources 仍然是事实来源。

## 三层结构

### Raw Sources

Raw sources 是不可变或追加式的事实来源。

包括：

- `ExecutionReport`
- trace
- `FeedbackEvent`
- `EvalLabel`
- eval replay 结果
- 人工确认记录

要求：

- 学习系统不能改写 raw sources。
- Wiki 页面必须引用 raw source id。
- raw source 中的敏感数据必须遵守 `docs/15-安全权限与数据边界.md`。

### Compiled Wiki

Compiled wiki 是 LLM 和人工协作维护的 Markdown 知识层。

位置：

- `memory/wiki/`

用途：

- 沉淀 review 噪音模式。
- 沉淀上下文召回经验。
- 沉淀 fix 成功和失败模式。
- 组织 skill、policy、eval 的长期经验。
- 让后续 agent 按需读取，而不是从所有历史记录重新推导。

### Wiki Schema

Wiki schema 是维护 wiki 的规则。

由这些文件共同承担：

- `AGENTS.md`
- `docs/07-学习系统.md`
- `docs/19-审计评价与学习闭环.md`
- `docs/21-Wiki式知识沉淀.md`

## 目录结构

```text
memory/wiki/
  index.md
  log.md
  review噪音模式.md
  上下文召回经验.md
  fix成功模式.md
  技能经验/
  策略经验/
  仓库规则/
```

第一版只创建：

- `memory/wiki/index.md`
- `memory/wiki/log.md`

其他页面由后续学习任务按需生成。

## index.md

`index.md` 是内容导向索引。

用途：

- 列出 wiki 页面。
- 给每个页面一句话摘要。
- 标注页面状态和适用范围。
- 帮助 agent 先读索引，再读取具体页面。

每次新增、重命名、废弃 wiki 页面都必须更新 `index.md`。

## log.md

`log.md` 是时间线日志。

用途：

- 记录 ingest、query、lint、review、rename、deprecate 等事件。
- 让 agent 理解最近 wiki 发生了什么。
- 为后续审计提供追加式轨迹。

日志条目必须使用稳定前缀：

```md
## [YYYY-MM-DD] event-type | title
```

示例：

```md
## [2026-04-24] ingest | 初始 wiki 结构
```

## Wiki 页面结构

普通 wiki 页面建议使用：

```md
# 页面标题

## 结论

这条经验现在如何指导 review bot。

## 适用范围

适用的仓库、skill、policy、文件类型或 PR 类型。

## 证据来源

- execution_id:
- finding_id:
- comment_id:
- feedback_event:
- eval_label:

## 反例

什么时候不适用。

## 关联页面

- [[页面名]]

## 状态

candidate / accepted / deprecated
```

## 写入流程

Wiki 写入必须经过候选和确认。

流程：

```mermaid
flowchart TD
  A[ExecutionReport / Trace / FeedbackEvent / EvalLabel] --> B[MemoryCandidate]
  B --> C{人工确认?}
  C -- 否 --> D[memory/candidates/]
  C -- 是 --> E[WikiCandidate]
  E --> F[更新 memory/wiki 页面]
  F --> G[更新 index.md]
  F --> H[追加 log.md]
```

## Query 回写

如果一次分析、复盘、对比或问题回答具有长期价值，可以回写 wiki。

允许回写：

- eval 复盘结论。
- 多次误报的共性模式。
- 上下文召回策略经验。
- fix proposal 采纳或失败模式。
- skill 适用边界。

禁止回写：

- 未经确认的个人猜测。
- secret、token、private key。
- 大段业务源码。
- 无 raw source 引用的结论。

## Wiki Lint

定期运行 wiki lint。

检查项：

- 孤立页面。
- 缺失 `index.md` 条目。
- 缺失 raw source 引用。
- 页面之间的矛盾。
- 过期结论。
- 缺失反例。
- 状态不明确。
- 不符合页面结构。

Lint 只能生成候选修复，不自动改变线上 policy 或 skill。

## 与 Context Retrieval 的关系

Wiki 页面可以作为 `ContextBundle` 的 `memory` source。

要求：

- 必须经过 `docs/18-上下文预算与来源追踪.md` 的 retrieval trace。
- 默认只读取 `index.md`。
- 只有任务相关时读取具体 wiki 页面。
- Wiki 页面不能突破 managed 上下文预算。
- Wiki 不能绕过 policy 和 guardrail。

## 不变量

- Raw sources 是事实来源，wiki 是提炼层。
- Wiki 页面必须引用 raw source。
- `index.md` 是内容索引，`log.md` 是追加时间线。
- Wiki 更新必须追加 log。
- Wiki 不能直接改变线上行为。
- Wiki 候选必须人工确认后才能成为 accepted 页面。
- Wiki 中不得保存 secret、token、private key 或大段业务源码。
