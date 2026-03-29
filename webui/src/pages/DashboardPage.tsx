import { useCallback, useEffect, useMemo, useState } from 'react'
import { fetchSummary } from '../api'
import type { SummaryResponse } from '../api'
import StatusBadge from '../components/StatusBadge'
import { EmptyState } from '../components/EmptyState'

type MetricAccent = 'primary' | 'info' | 'success' | 'danger' | 'secondary'
type MetricCardConfig = { title: string; value: string | number; accent: MetricAccent }

export default function DashboardPage() {
  const [data, setData] = useState<SummaryResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [refreshing, setRefreshing] = useState(false)
  const [lastRefreshed, setLastRefreshed] = useState('尚未刷新')

  const loadSummary = useCallback(async () => {
    const summary = await fetchSummary()
    setData(summary)
    setLastRefreshed(new Date().toLocaleTimeString())
  }, [])

  useEffect(() => {
    (async () => {
      setLoading(true)
      setError(null)
      try {
        await loadSummary()
      } catch (err) {
        setError((err as Error).message)
      } finally {
        setLoading(false)
      }
    })()
  }, [loadSummary])

  const handleRefresh = useCallback(async () => {
    setRefreshing(true)
    setError(null)
    try {
      await loadSummary()
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setRefreshing(false)
    }
  }, [loadSummary])

  const metrics: MetricCardConfig[] = useMemo(() => {
    if (!data) return []
    const total = data.totals.total
    const success = data.totals.success ?? 0
    const partial = data.totals.partial ?? 0
    const failed = (data.totals.failed ?? 0) + (data.totals.stale ?? 0)
    const running = data.totals.running ?? 0
    const averagePerDay = data.dailyStats.length > 0
      ? Math.round(data.dailyStats.reduce((sum, item) => sum + item.total, 0) / data.dailyStats.length)
      : 0

    return [
      { title: '任务总数', value: total, accent: 'primary' },
      { title: '进行中', value: running, accent: 'info' },
      { title: '已完成', value: success, accent: 'success' },
      { title: '部分成功', value: partial, accent: 'secondary' },
      { title: '失败 / 过期', value: failed, accent: 'danger' },
      { title: '日均任务', value: averagePerDay, accent: 'secondary' },
    ]
  }, [data])

  const maxProject = useMemo(() => {
    if (!data) return 1
    return Math.max(...data.projectStats.map((item) => item.total), 1)
  }, [data])

  return (
    <section className="dashboard-module">
      <div className="card module-card hero-module">
        <div className="hero-content">
          <div>
            <p className="eyebrow">AI 审核联动</p>
            <h1>Review 管控工作台</h1>
            <p className="muted">自动巡检 + 人工补录，一站式追踪任务状态、配置关键参数。</p>
            <div className="chip-row">
              <span className="chip">自动巡检</span>
              <span className="chip">任务可视化</span>
              <span className="chip">可编辑配置</span>
            </div>
            <div className="hero-actions">
              <button
                type="button"
                className="pill-icon"
                onClick={handleRefresh}
                disabled={refreshing}
                aria-label="刷新数据"
              >
                ⟳
              </button>
            </div>
          </div>
          <div className="hero-highlights">
            <div className="hero-highlight">
              <span>平台状态</span>
              <strong>ONLINE</strong>
            </div>
            <div className="hero-highlight">
              <span>服务端口</span>
              <strong>17001</strong>
            </div>
            <div className="hero-highlight">
              <span>最近刷新</span>
              <strong>{lastRefreshed}</strong>
            </div>
          </div>
        </div>
      </div>

      {loading && <DashboardSkeleton />}
      {error && <div className="card module-card error">{error}</div>}

      {data && !loading && !error && (
        <>
          <div className="metrics-grid">
            {metrics.map((metric) => (
              <MetricCard key={metric.title} {...metric} />
            ))}
          </div>

          <div className="visual-grid">
            <div className="card visual-card">
              <div className="card-header">
                <h2>任务流量折线</h2>
                <span className="muted">最近 7 天</span>
              </div>
              <TrendLine data={data.dailyStats} />
            </div>
            <div className="card visual-card">
              <div className="card-header">
                <h2>高频项目</h2>
                <span className="muted">最近任务 Top5</span>
              </div>
              {data.projectStats.length === 0 ? (
                <EmptyState message="最近还没有项目数据" />
              ) : (
                <ul className="project-list">
                  {data.projectStats.map((item) => (
                    <li key={item.projectPath}>
                      <div className="project-header">
                        <strong>{item.projectPath}</strong>
                        <span>{item.total}</span>
                      </div>
                      <div className="project-meter">
                        <div className="fill" style={{ width: `${(item.total / maxProject) * 100}%` }} />
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          <div className="card module-card">
            <div className="card-header">
              <h2>最近任务</h2>
              <span className="muted">最新 5 条记录</span>
            </div>
            {data.recentTasks.length === 0 ? (
              <EmptyState message="暂无任务" />
            ) : (
              <div className="table-wrapper">
                <table>
                  <thead>
                    <tr>
                      <th className="sticky-cell">MR</th>
                      <th>状态</th>
                      <th>项目</th>
                      <th>时间</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.recentTasks.map((task) => (
                      <tr key={task.id}>
                        <td className="sticky-cell">
                          <a href={task.mrUrl} target="_blank" rel="noreferrer">
                            {task.projectPath ?? '未命名'} / #{task.mrIid ?? '?'}
                          </a>
                          <div className="muted">{task.id}</div>
                        </td>
                        <td className="status-cell"><StatusBadge status={task.status} /></td>
                        <td>{task.projectPath ?? '—'}</td>
                        <td>{new Date(task.createdAt).toLocaleString()}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}
    </section>
  )
}

function TrendLine({ data }: { data: { label: string; total: number }[] }) {
  if (!data.length) return <p className="muted">暂无数据</p>
  const maxValue = Math.max(...data.map((item) => item.total), 1)
  const width = 280
  const height = 120
  const stepX = data.length === 1 ? 0 : width / (data.length - 1)
  const points = data
    .map((item, index) => {
      const x = index * stepX
      const y = height - (item.total / maxValue) * height
      return `${x},${y}`
    })
    .join(' ')

  return (
    <div className="trend-line">
      <svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none">
        <defs>
          <linearGradient id="trendGradient" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#7dd3fc" />
            <stop offset="100%" stopColor="#818cf8" />
          </linearGradient>
        </defs>
        <polyline
          fill="none"
          stroke="url(#trendGradient)"
          strokeWidth="4"
          strokeLinecap="round"
          points={points}
        />
      </svg>
      <div className="trend-labels">
        {data.map((item) => (
          <span key={item.label}>{item.label}</span>
        ))}
      </div>
    </div>
  )
}

function MetricCard({ title, value, accent }: MetricCardConfig) {
  return (
    <div className={`metric-card ${accent}`}>
      <span className="metric-label">{title}</span>
      <strong className="metric-value">{value}</strong>
    </div>
  )
}

function DashboardSkeleton() {
  return (
    <>
      <div className="metrics-grid">
        {Array.from({ length: 6 }).map((_, index) => (
          <div key={index} className="metric-card skeleton-block" style={{ height: 110 }} />
        ))}
      </div>
      <div className="visual-grid">
        {Array.from({ length: 2 }).map((_, index) => (
          <div key={index} className="card visual-card skeleton-block" style={{ height: 220 }} />
        ))}
      </div>
      <div className="card module-card skeleton-block" style={{ height: 240 }} />
    </>
  )
}
