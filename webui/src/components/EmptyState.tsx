interface EmptyStateProps {
  message: string
  icon?: string
}

export function EmptyState({ message, icon = '🪄' }: EmptyStateProps) {
  return (
    <div className="empty-state">
      <span>{icon}</span>
      <p>{message}</p>
    </div>
  )
}
