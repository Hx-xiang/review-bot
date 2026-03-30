import type { MergeRequest, MRChange } from '../gitlab/types.js'

const MAX_DIFF_LINES = 200

function truncateDiff(diff: string): string {
  const lines = diff.split('\n')
  if (lines.length <= MAX_DIFF_LINES) return diff
  return lines.slice(0, MAX_DIFF_LINES).join('\n') + `\n... (截断，原始 diff 共 ${lines.length} 行)`
}

export function buildPrompt(mr: MergeRequest, changes: MRChange[]): string {
  const fileSections = changes.map((c) => {
    const path = c.new_path || c.old_path
    const label = c.new_file
      ? '新增文件'
      : c.deleted_file
        ? '删除文件'
        : c.renamed_file
          ? `重命名自 ${c.old_path}`
          : '修改'
    return `### 文件：${path}（${label}）\n\`\`\`diff\n${truncateDiff(c.diff)}\n\`\`\``
  }).join('\n\n')

  return `你是一位资深工程师，请对以下 Merge Request 进行 Code Review。

## MR 信息
- 标题：${mr.title}
- 分支：${mr.source_branch} → ${mr.target_branch}

## 变更内容

${fileSections}

## 任务要求
请仔细阅读以上 diff，对代码质量、安全性、可维护性、性能等方面进行评审。
所有面向用户的评审内容必须使用简体中文，包括 summary、blocking_findings.message、suggestions.message，以及 findings 中的 summary 和 body。

请以 JSON 格式输出结果，字段说明如下：
- summary：对本次 MR 的整体描述（1-3句话）
- blocking_findings：必须修复的问题列表，每项包含 file（文件路径）、line（行号，可选）、message（问题描述）、severity（"error" 或 "warning"）
- suggestions：可选的改进建议列表，每项包含 file（文件路径）、message（建议内容）
- findings：结构化 review 结论列表，支持两种类型：
  - 能精确定位到当前 MR diff 且可稳定挂行的意见 → kind: "line-comment"
  - 跨文件、总结性、或无法稳定定位的意见 → kind: "overview-comment"

line-comment 要求：
- 必须包含 severity（"blocking" | "important" | "info"）
- 必须包含 summary、body、file
- 必须至少包含 newLine 或 oldLine 之一
- 必须包含 confidence（"high" | "medium" | "low"）

overview-comment 要求：
- 必须包含 severity（"blocking" | "important" | "info"）
- 必须包含 summary、body、confidence
- 必须包含 fallbackReason（"cross-file" | "summary-only" | "missing-line" | "invalid-location"）
- file 可选

重要规则：
- 如果不能精确定位到当前 MR diff，请输出 overview-comment
- 禁止为了挂行而猜测行号
- 低置信度或定位不稳定的意见，不要伪造成 line-comment

输出格式示例：
{
  "summary": "...",
  "blocking_findings": [
    { "file": "src/foo.ts", "line": 10, "message": "...", "severity": "error" }
  ],
  "suggestions": [
    { "file": "src/bar.ts", "message": "..." }
  ],
  "findings": [
    { "severity": "blocking", "kind": "line-comment", "summary": "...", "body": "...", "file": "src/foo.ts", "newLine": 10, "confidence": "high" },
    { "severity": "important", "kind": "overview-comment", "summary": "...", "body": "...", "confidence": "medium", "fallbackReason": "cross-file" }
  ]
}`
}
