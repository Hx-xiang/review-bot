import { useCallback, useEffect, useMemo, useState } from 'react'
import StatusBadge from '../components/StatusBadge'
import Modal from '../components/Modal'
import { EmptyState } from '../components/EmptyState'
import { fetchSummary, createTask, deleteTask, fetchTasks, type CreateTaskPayload } from '../api'
import type { TaskDto } from '../types'

const PAGE_SIZE = 10
const STATUS_OPTIONS = [
  { value: 'all', label: '全部' },
  { value: 'queued', label: '排队中' },
  { value: 'running', label: '进行中' },
  { value: 'success', label: '已完成' },
  { value: 'partial', label: '部分成功' },
  { value: 'failed', label: '失败' },
  { value: 'stale', label: '过期' },
] as const

export default function TasksPage() {
  const [page, setPage] = useState(1)
  const [tasks, setTasks] = useState<TaskDto[]>([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [refreshFlag, setRefreshFlag] = useState(0)
  const [isModalOpen, setModalOpen] = useState(false)
  const [isCreating, setIsCreating] = useState(false)
  const [statusFilter, setStatusFilter] = useState<(typeof STATUS_OPTIONS)[number]['value']>('all')
  const [projectFilter, setProjectFilter] = useState('')
  const [statusCounts, setStatusCounts] = useState<Record<string, number>>({})

  const totalPages = useMemo(() => Math.max(1, Math.ceil(total / PAGE_SIZE)), [total])
  useEffect(() => {
    (async () => {
      try {
        const summary = await fetchSummary()
        setStatusCounts(summary.totals)
      } catch {
        // ignore summary errors
      }
    })()
  }, [])


  const loadTasks = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const data = await fetchTasks({
        page,
        pageSize: PAGE_SIZE,
        status: statusFilter === 'all' ? undefined : statusFilter,
        projectPath: projectFilter.trim() || undefined,
      })
      setTasks(data.items)
      setTotal(data.total)
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setLoading(false)
    }
  }, [page, statusFilter, projectFilter])

  useEffect(() => {
    loadTasks()
  }, [loadTasks, refreshFlag])

  const clearFilters = () => {
    setStatusFilter('all')
    setProjectFilter('')
    setPage(1)
    setRefreshFlag((flag) => flag + 1)
  }

  const handleCreate = async (payload: CreateTaskPayload) => {
    setIsCreating(true)
    try {
      await createTask(payload)
      setModalOpen(false)
      setPage(1)
      setRefreshFlag((flag) => flag + 1)
    } catch (err) {
      alert(`创建任务失败：${(err as Error).message}`)
    } finally {
      setIsCreating(false)
    }
  }

  const handleDelete = async (task: TaskDto) => {
    const confirmed = window.confirm(`确认删除任务 ${task.id} 吗？`)
    if (!confirmed) return

    try {
      await deleteTask(task.id)
      setRefreshFlag((flag) => flag + 1)
    } catch (err) {
      alert(`删除失败：${(err as Error).message}`)
    }
  }

  return (
    <section>
      <div className="card section-card">
        <header className="section-header">
          <div>
            <p className="eyebrow">实时任务</p>
            <h1>Review 任务</h1>
            <p>查看、补录或手动删除 review 任务记录</p>
          </div>
          <button type="button" className="primary" onClick={() => setModalOpen(true)}>
            + 新建任务
          </button>
        </header>
        <div className="section-controls">
          <div className="chip-row wrap">
            {STATUS_OPTIONS.map((option) => {
              const count = option.value === 'all'
                ? statusCounts.total ?? 0
                : statusCounts[option.value] ?? 0
              return (
                <button
                  key={option.value}
                  type="button"
                  className={`chip-button ${statusFilter === option.value ? 'active' : ''}`}
                  onClick={() => {
                    setStatusFilter(option.value)
                    setPage(1)
                  }}
                >
                  {option.label}
                  <span className="chip-count">{count}</span>
                </button>
              )
            })}
            <button type="button" className="chip-button ghost" onClick={clearFilters}>重置</button>
          </div>
          <div className="filter-input">
            <input
              placeholder="按项目路径筛选"
              value={projectFilter}
              onChange={(event) => {
                setProjectFilter(event.target.value)
                setPage(1)
              }}
            />
            {projectFilter && (
              <button type="button" onClick={() => setProjectFilter('')}>清空</button>
            )}
          </div>
        </div>
      </div>

      <div className="card data-card">
        {loading ? (
          <TaskSkeleton />
        ) : error ? (
          <p className="error">{error}</p>
        ) : tasks.length === 0 ? (
          <div className="table-wrapper"><EmptyState message="暂未有任务记录" /></div>
        ) : (
          <>
            <div className="table-wrapper">
              <table>
                <thead>
                  <tr>
                    <th className="sticky-cell">MR</th>
                    <th>状态</th>
                    <th>项目</th>
                    <th>创建时间</th>
                    <th>更新时间</th>
                    <th>触发人</th>
                    <th>操作</th>
                  </tr>
                </thead>
                <tbody>
                  {tasks.map((task) => (
                    <tr key={task.id}>
                      <td className="sticky-cell">
                        <div className="mr-cell">
                          <a href={task.mrUrl} target="_blank" rel="noreferrer">
                            {task.projectPath ?? '未命名'} / #{task.mrIid ?? '?'}
                          </a>
                          <span className="id-inline">{task.id}</span>
                        </div>
                      </td>
                      <td className="status-cell"><StatusBadge status={task.status} /></td>
                      <td>{task.projectPath ?? '—'}</td>
                      <td>{formatDate(task.createdAt)}</td>
                      <td>{formatDate(task.updatedAt)}</td>
                      <td>
                        {task.senderContext?.dingtalkId ?? task.senderContext?.staffId ?? '—'}
                      </td>
                      <td>
                        <button type="button" className="link" onClick={() => handleDelete(task)}>
                          删除
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="pagination">
              <button type="button" className="pager-button" disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>
                上一页
              </button>
              <div className="pager-info">{page} / {totalPages}</div>
              <button
                type="button"
                className="pager-button"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              >
                下一页
              </button>
            </div>
          </>
        )}
      </div>

      <Modal title="新建 review 任务" isOpen={isModalOpen} onClose={() => setModalOpen(false)}>
        <AddTaskForm onSubmit={handleCreate} submitting={isCreating} />
      </Modal>
    </section>
  )
}

function AddTaskForm({ onSubmit, submitting }: { onSubmit: (payload: CreateTaskPayload) => Promise<void>; submitting: boolean }) {
  const [mrUrl, setMrUrl] = useState('')

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!mrUrl.trim()) {
      alert('MR 链接不能为空')
      return
    }
    await onSubmit({ mrUrl: mrUrl.trim() })
    setMrUrl('')
  }

  return (
    <form className="form" onSubmit={submit}>
      <label>
        MR 链接
        <input
          name="mrUrl"
          value={mrUrl}
          onChange={(event) => setMrUrl(event.target.value)}
          placeholder="https://git-web..."
          required
        />
      </label>
      <button type="submit" className="primary" disabled={submitting}>
        {submitting ? '创建中…' : '提交'}
      </button>
    </form>
  )
}

function formatDate(timestamp?: number) {
  if (!timestamp) return '—'
  return new Date(timestamp).toLocaleString()
}

function TaskSkeleton() {
  return (
    <div className="table-skeleton">
      {Array.from({ length: 5 }).map((_, index) => (
        <div key={index} className="skeleton-row">
          <span className="skeleton-line" style={{ width: "14%" }} />
          <span className="skeleton-line" style={{ width: "18%" }} />
          <span className="skeleton-line" style={{ width: "22%" }} />
          <span className="skeleton-line" style={{ width: "30%" }} />
          <span className="skeleton-line" style={{ width: "16%" }} />
        </div>
      ))}
    </div>
  )
}
