export type TaskStatus = 'queued' | 'running' | 'success' | 'partial' | 'failed' | 'stale'

export interface SenderContextDto {
  staffId?: string
  dingtalkId?: string
  conversationId?: string
  nick?: string
}

export interface TaskDto {
  id: string
  status: TaskStatus | string
  mrUrl: string
  projectPath?: string
  mrIid?: number
  headSha?: string
  createdAt: number
  updatedAt: number
  senderContext?: SenderContextDto
}

export interface SettingDto {
  key: string
  value: unknown
  description?: string
  updatedAt: number
}
