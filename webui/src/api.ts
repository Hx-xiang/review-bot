import type { SettingDto, TaskDto } from './types'

const API_BASE = '/admin/api'

type FetchOptions = RequestInit & { expectJson?: boolean }

async function request<T = unknown>(path: string, options: FetchOptions = {}): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, {
    headers: {
      'content-type': 'application/json',
      ...(options.headers ?? {}),
    },
    ...options,
  })

  if (!response.ok) {
    const message = await response.text()
    throw new Error(message || response.statusText)
  }

  if (options.expectJson === false) {
    return undefined as T
  }

  return response.json() as Promise<T>
}

export interface TaskListResponse {
  items: TaskDto[]
  page: number
  pageSize: number
  total: number
}

export interface TaskListQuery {
  page: number
  pageSize: number
  status?: string
  projectPath?: string
}

export async function fetchTasks({ page, pageSize, status, projectPath }: TaskListQuery) {
  const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize) })
  if (status && status !== 'all') params.set('status', status)
  if (projectPath) params.set('projectPath', projectPath)
  return request<TaskListResponse>(`/tasks?${params.toString()}`)
}

export interface CreateTaskPayload {
  mrUrl: string
  projectPath?: string
  mrIid?: number
  headSha?: string
  status?: string
  senderStaffId?: string
  senderDingtalkId?: string
  conversationId?: string
  sessionWebhook?: string
  sessionWebhookExpiredAt?: number
}

export async function createTask(payload: CreateTaskPayload) {
  return request<TaskDto>('/tasks', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export async function deleteTask(id: string) {
  await request(`/tasks/${id}`, { method: 'DELETE', expectJson: false })
}

export async function fetchSettings() {
  return request<{ items: SettingDto[] }>('/settings')
}

export async function updateSetting(key: string, value: unknown, description?: string) {
  return request<SettingDto>(`/settings/${encodeURIComponent(key)}`, {
    method: 'PUT',
    body: JSON.stringify({ value, description }),
  })
}

export interface SummaryResponse {
  totals: Record<string, number> & { total: number }
  dailyStats: { label: string; total: number }[]
  projectStats: { projectPath: string; total: number }[]
  recentTasks: TaskDto[]
}

export async function fetchSummary() {
  return request<SummaryResponse>('/summary')
}
