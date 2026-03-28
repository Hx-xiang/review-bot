function formatChecks(checksLine: string): string[] {
  const matches = Array.from(checksLine.matchAll(/(lint|typecheck|unit)\s*:\s*([^\s]+)/g))
  if (matches.length === 0) {
    return ['- lint: skip', '- typecheck: skip', '- unit: skip']
  }

  return matches.map(([, key, value]) => `- ${key}: ${value}`)
}

function formatDeepReviewSuccessMessage(message: string): string | null {
  if (!message.includes('Deep Review 完成')) return null

  const summaryMatch = message.match(/摘要:\s*([^\n]+)/)
  const riskMatch = message.match(/风险:\s*([^\n]+)/)
  const confidenceMatch = message.match(/置信度:\s*([^\n]+)/)
  const findingCountMatch = message.match(/问题:\s*(\d+)\s*条/)
  const findingsSectionMatch = message.match(/问题:\s*\d+\s*条\s*([\s\S]*)$/)

  const findings = findingsSectionMatch?.[1]
    ?.split('\n')
    .map((item) => item.trim())
    .filter(Boolean)
    ?? []

  return [
    '# Deep Review 完成',
    '',
    '**摘要**',
    `- ${summaryMatch?.[1]?.trim() || '无'}`,
    '',
    '**风险**',
    `- ${riskMatch?.[1]?.trim() || 'unknown'}`,
    '',
    '**置信度**',
    `- ${confidenceMatch?.[1]?.trim() || 'unknown'}`,
    '',
    `**问题（${findingCountMatch?.[1] || '0'}）**`,
    ...(findings.length > 0 ? findings : ['- 无']),
  ].join('\n')
}

function formatSuccessMessage(message: string): string | null {
  if (!message.includes('Review 完成')) return null

  const summaryMatch = message.match(/摘要:\s*([^\n]+)/)
  const commentStatsMatch = message.match(/评论发布:\s*已挂行\s*(\d+)\s*条\s*\/\s*回退\s*(\d+)\s*条/)
  const blockingCountMatch = message.match(/阻断问题:\s*(\d+)\s*个/)
  const checksMatch = message.match(/检查:\s*([^\n]+)/)
  const findingsSectionMatch = message.match(/阻断问题明细:\s*([\s\S]*?)(?:\n检查:|$)/)

  const summary = summaryMatch?.[1]?.trim() || '无'
  const blockingCount = blockingCountMatch?.[1] || '0'
  const fallbackCount = Number(commentStatsMatch?.[2] ?? '0')
  const findings = findingsSectionMatch?.[1]
    ?.split('\n')
    .map(item => item.trim())
    .filter(Boolean)
    ?? []
  const blockingLines = findings.length > 0 ? findings : ['- 无']
  const checkLines = formatChecks(checksMatch?.[1] ?? '')

  return [
    '# Review 完成',
    '',
    '**摘要**',
    `- ${summary}`,
    ...(commentStatsMatch
      ? [
          '',
          '**评论发布**',
          `- 已挂行 ${commentStatsMatch[1]} 条`,
          `- 已回退 ${commentStatsMatch[2]} 条`,
          ...(fallbackCount > 0
            ? ['- 回退原因：跨文件、总结性或无法稳定定位的意见不会强制挂行']
            : []),
        ]
      : []),
    '',
    `**阻断问题（${blockingCount}）**`,
    ...blockingLines,
    '',
    '**检查结果**',
    ...checkLines,
  ].join('\n')
}

function formatFailureMessage(message: string): string | null {
  if (!message.includes('review 失败')) return null

  const taskIdMatch = message.match(/task:\s*([a-z0-9-]+)/i)
  const inlineErrorMatch = message.match(/review 失败(?:\s*\(task:\s*[a-z0-9-]+\))?:\s*([\s\S]+)/i)
  const errorBody = inlineErrorMatch?.[1]?.trim() || message.replace(/^❌\s*/, '').trim()

  const lines = ['# Review 失败', '']
  if (taskIdMatch?.[1]) {
    lines.push('**任务**', `- ${taskIdMatch[1]}`, '')
  }
  lines.push('**错误信息**', `- ${errorBody}`)
  return lines.join('\n')
}

export function formatReviewMessage(message: string): string {
  return formatDeepReviewSuccessMessage(message)
    ?? formatSuccessMessage(message)
    ?? formatFailureMessage(message)
    ?? message
}
