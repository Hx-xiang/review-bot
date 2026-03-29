interface StatusBadgeProps {
  status: string
}

const STATUS_LABELS: Record<string, string> = {
  queued: '排队中',
  running: '进行中',
  success: '完成',
  partial: '部分成功',
  failed: '失败',
  stale: '过期',
}

export default function StatusBadge({ status }: StatusBadgeProps) {
  const label = STATUS_LABELS[status] ?? status
  const statusKey = STATUS_LABELS[status] ? status : 'neutral'
  return <span className={`status-badge status-${statusKey}`}>{label}</span>
}
