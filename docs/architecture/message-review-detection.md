# Message Review Detection 设计文档

- 状态：Draft
- 类型：设计文档 / 长期维护文档
- 最近更新：2026-03-17
- 关联模块：`message-ingress`、`task-orchestration`
- 关联文档：
  - `docs/architecture/message-ingress.md`
  - `docs/architecture/technical-architecture.md`
  - `docs/architecture/module-boundaries.md`

---

## 1. 文档目标

本文档定义 review-bot 在聊天消息场景下，如何将用户输入识别为一次 review 请求。

重点回答：

- 什么样的消息会触发 review
- 如何从自然语言中去噪并识别 MR 链接
- 哪些输入支持，哪些输入不支持
- 在不同失败场景下应如何回复
- review 任务的同步回复与异步结果回复应该如何组织

本文档只讨论**消息识别与入口行为协议**，不展开 review 执行链内部实现。

---

## 2. 设计结论

当前版本采用：

> **URL-first 的 review 识别协议**

即：

- 不再依赖显式命令词 `review`
- 不支持 `status`
- 只要一条消息中包含**且仅包含一个合法的 GitLab MR URL**，就默认触发一次 review

这是一个以“链接”为核心、以“自然语言去噪”为辅助的输入识别方案。

---

## 3. 约束范围

### 3.1 当前支持的 GitLab 域名

当前仅支持：

- `https://git-web.shulex-tech.com`

### 3.2 当前支持的链接类型

当前仅支持 GitLab Merge Request 链接，格式如下：

```text
https://git-web.shulex-tech.com/<group>/<repo>/-/merge_requests/<iid>
```

示例：

```text
https://git-web.shulex-tech.com/shulex-fe/shulex-voc/-/merge_requests/1745
```

### 3.3 当前不支持的能力

当前明确不支持：

- `status` 命令
- 一个消息处理多个 MR
- 只发 MR 编号，不发完整链接
- 处理非 `git-web.shulex-tech.com` 域名的链接
- 处理非 MR 类型的 GitLab 链接（project、commit、issue、pipeline 等）

---

## 4. 识别协议

### 4.1 触发条件

当一条消息满足以下全部条件时，系统自动发起 review：

1. 从消息中提取到 **且仅提取到一个 URL**
2. URL 的 host 为 `git-web.shulex-tech.com`
3. URL 的 path 符合 GitLab MR 链接格式：
   - `/<group>/<repo>/-/merge_requests/<iid>`
4. 可以从路径中稳定解析出：
   - `projectPath`
   - `iid`

满足后，无论用户是否显式说出 `review` / `看看` / `帮我看看`，都默认视为一次 review 请求。

### 4.2 自然语言去噪原则

以下内容视为“噪声”或“辅助语气”，不影响触发：

- 开头 mention：`@你`、`@bot`
- 中文 / 英文标点
- 礼貌词：`麻烦`、`帮我`、`看下`、`看看`
- review 同义表达：`review 一下`、`帮我看看`、`帮忙看下`

因此以下输入应被视为等价：

- `<MR_URL>`
- `@你，<MR_URL>`
- `@你 帮我看看 <MR_URL>`
- `review 一下这个 <MR_URL>`
- `这个 MR 麻烦看下：<MR_URL>`

### 4.3 不依赖命令词

后续识别逻辑不要求用户必须输入：

- `review`
- `status`
- 任意固定命令前缀

协议核心是：

> “消息中是否存在唯一一个可处理的 GitLab MR URL”

---

## 5. 支持 / 不支持输入矩阵

### 5.1 支持

| 输入示例 | 是否支持 | 原因 |
|---|---|---|
| `<MR_URL>` | 支持 | 唯一合法 MR URL |
| `@你，<MR_URL>` | 支持 | mention 去噪后仍为唯一合法 MR URL |
| `帮我看看 <MR_URL>` | 支持 | 自然语言去噪后仍为唯一合法 MR URL |
| `review 一下这个 <MR_URL>` | 支持 | 命令词不是必须，但可作为语义噪声保留 |
| `这个帮忙看下：<MR_URL>` | 支持 | 唯一合法 MR URL |

### 5.2 不支持

| 输入示例 | 是否支持 | 原因 |
|---|---|---|
| `帮我看看` | 不支持 | 无 URL |
| `1745 这个帮我看下` | 不支持 | 无完整 MR URL |
| `<MR_URL_1> <MR_URL_2>` | 不支持 | 同一消息多个 URL |
| `https://gitlab.com/...` | 不支持 | 域名不在支持范围 |
| `https://git-web.shulex-tech.com/group/repo/-/issues/1` | 不支持 | 不是 MR 链接 |
| `https://git-web.shulex-tech.com/group/repo` | 不支持 | 不是 MR 链接 |

---

## 6. 失败分类与回复策略

失败回复应做到：

- 对用户可理解
- 不暴露不必要内部细节
- 能区分“输入问题”和“系统问题”
- 在需要用户动作时，给出明确提示

### 6.1 未识别到 URL

条件：

- 消息中没有 URL

建议回复：

> 我没有识别到可 review 的 GitLab MR 链接。  
> 目前仅支持 `https://git-web.shulex-tech.com` 下的 Merge Request 链接。

### 6.2 URL 数量大于 1

条件：

- 同一条消息中出现多个 URL

建议回复：

> 我一次只支持处理一个 MR。  
> 请每次只发送一个 GitLab Merge Request 链接。

### 6.3 域名不支持

条件：

- URL host 不是 `git-web.shulex-tech.com`

建议回复：

> 这个链接目前不在支持范围内。  
> 当前仅支持 `https://git-web.shulex-tech.com` 下的 Merge Request 链接。

### 6.4 不是合法 MR 链接

条件：

- host 合法，但 path 不是 `/-/merge_requests/<iid>` 格式

建议回复：

> 这个链接看起来不是有效的 GitLab Merge Request 链接。  
> 请直接发送 MR 链接，例如：`https://git-web.shulex-tech.com/<group>/<repo>/-/merge_requests/123`

### 6.5 MR 不存在或不可访问

条件：

- GitLab 返回 404
- 或无法读取到该 MR 的元信息

建议回复：

> 我没能读取到这个 MR。  
> 可能是链接有误，或者该 MR 当前不可访问，请你确认链接是否正确。

### 6.6 权限不足

条件：

- GitLab 返回 401 / 403

建议回复：

> 我暂时没有权限读取这个 MR 所在仓库。  
> 请确认当前 bot 账号是否已加入对应项目，并具备读取 Merge Request 的权限。

### 6.7 系统侧异常

条件：

- GitLab 超时
- Review 执行异常
- AI 调用异常
- 未归类的内部错误

建议回复：

> 这次 review 执行失败了。  
> 不是你的输入问题，更像是系统侧异常。你可以稍后重试一次；如果持续失败，我再继续排查。

---

## 7. 回复节奏设计

当前 review 协议采用固定“两段式回复”。

### 7.1 第一段：收到并开始执行

当消息通过识别，并准备进入 review 流程后，立即同步回复：

> 我已收到该 MR，正在 review。  
> 链接：`<MR_URL>`

这条回复的目标是：

- 确认消息已被系统接收
- 确认识别出的目标 MR 是哪个
- 告知用户 review 已开始，无需额外查询状态

### 7.2 第二段：review 完成后返回结果

review 流程完成后，再异步发送最终 review 结果。

该结果消息应至少包含：

- MR 标题
- review 总结
- 阻断问题数量
- 关键问题列表
- 可选建议列表

如果 review 失败，则发送失败消息，而不是要求用户再查状态。

### 7.3 不支持 status 的理由

当前阶段不支持 `status`，原因是：

- review 任务预计不是长耗时任务
- 用户更关心最终结果，不关心过程轮询
- “同步 ack + 异步结果”已经满足当前交互预期
- 可以减少协议复杂度与入口心智负担

---

## 8. 建议的识别流程

建议后续实现拆成两个步骤。

### 8.1 Step 1：URL 提取与基础清洗

输入：原始聊天消息

职责：

- 提取消息中的 URL 列表
- 去掉 mention、无关标点等噪声
- 保留原始文本用于日志和问题排查

输出示意：

```ts
interface ExtractedMessageSignals {
  rawText: string
  urls: string[]
}
```

### 8.2 Step 2：Review 请求检测

输入：已提取出的 URL 信号

职责：

- 校验 URL 数量是否为 1
- 校验 host 是否受支持
- 校验 path 是否为 MR 结构
- 解析 `projectPath` 和 `iid`
- 输出结构化检测结果

输出示意：

```ts
type ReviewRequestDetectionResult =
  | {
      ok: true
      mrUrl: string
      projectPath: string
      iid: number
    }
  | {
      ok: false
      code:
        | 'NO_URL'
        | 'MULTIPLE_URLS'
        | 'UNSUPPORTED_HOST'
        | 'INVALID_MR_URL'
    }
```

### 8.3 Step 3：任务创建与执行移交

当检测结果为 `ok: true` 时：

- 进入 `task-orchestration`
- 生成任务或触发执行
- 立即发送 ack
- review 完成后发送最终结果

---

## 9. 架构落点建议

### 9.1 属于 message-ingress 的内容

- URL 提取
- 基础消息去噪
- MR 链接识别
- 输入合法性判定
- 同步 ack 文案生成

### 9.2 不属于 message-ingress 的内容

- 任务幂等策略细节
- 任务生命周期管理
- GitLab 深层访问策略
- review 执行逻辑
- AI 结果生成逻辑
- 最终结果格式化策略的业务规则

### 9.3 属于 task-orchestration 的内容

- 基于合法 MR 请求创建任务
- 去重 / 幂等
- 管理任务状态
- 调度 review 执行
- 接收 review 结果并触发异步通知

---

## 10. 后续扩展方向

### 10.1 支持更多 GitLab 域名

当前实现应把受支持 host 做成可扩展配置，而不是写死在散落的业务逻辑中。

未来可扩展为：

- host allowlist
- path pattern registry

### 10.2 支持更多消息命令

当前不做 `status`。如果未来重新引入，应单独定义：

- 新的命令识别协议
- 与 URL-first review 的优先级关系
- 错误回复与歧义处理规则

### 10.3 支持 richer payload

如果上游未来提供结构化消息事件（例如附件、引用消息、channel metadata），可以增强 message-ingress，但不改变本协议的核心：

- 一个合法 MR URL → 一次 review 请求

---

## 11. 当前结论

当前最合适的消息识别方案不是“严格命令解析”，也不是“完全自由的自然语言意图识别”，而是：

> **单个合法 GitLab MR URL 驱动的 review 识别协议**

它具备以下优点：

- 对用户自然
- 对系统可控
- 触发条件清晰
- 错误边界清晰
- 易于测试
- 易于后续扩展

这是当前 review-bot 最适合的消息入口方案。
