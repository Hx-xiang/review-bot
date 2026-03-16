import type { MergeRequest, MRChange } from '../gitlab/client.js'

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

请以 JSON 格式输出结果，字段说明如下：
- summary：对本次 MR 的整体描述（1-3句话）
- blocking_findings：必须修复的问题列表，每项包含 file（文件路径）、line（行号，可选）、message（问题描述）、severity（"error" 或 "warning"）
- suggestions：可选的改进建议列表，每项包含 file（文件路径）、message（建议内容）

输出格式示例：
{
  "summary": "...",
  "blocking_findings": [
    { "file": "src/foo.ts", "line": 10, "message": "...", "severity": "error" }
  ],
  "suggestions": [
    { "file": "src/bar.ts", "message": "..." }
  ]
}`
}
