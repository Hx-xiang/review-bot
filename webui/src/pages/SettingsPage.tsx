import { useEffect, useState } from 'react'
import { fetchSettings, updateSetting } from '../api'
import type { SettingDto } from '../types'

const KNOWN_FIELDS = [
  {
    key: 'gitlab_base_url',
    label: 'GitLab 基础地址',
    placeholder: 'https://git-web.example.com',
    description: '用于覆盖 env 中的 GITLAB_BASE_URL（可选）',
  },
  {
    key: 'repo_home_url',
    label: '仓库地址',
    placeholder: 'https://git-web.example.com/group/repo',
    description: '默认展示或跳转使用的仓库地址',
  },
  {
    key: 'review_bot_url',
    label: 'Review Bot 服务地址',
    placeholder: 'http://localhost:17001/message',
    description: 'OpenClaw 触发 review 命令时调用的入口地址',
  },
  {
    key: 'dingtalk_app_key',
    label: '钉钉 App Key',
    placeholder: 'dingxxxx',
    description: '钉钉接入凭证 APP KEY',
  },
  {
    key: 'dingtalk_app_secret',
    label: '钉钉 App Secret',
    placeholder: 'secretxxxx',
    description: '钉钉接入凭证 APP SECRET',
  },
  {
    key: 'dingtalk_webhook_token',
    label: '钉钉机器人 Token',
    placeholder: 'xxxx',
    description: '钉钉自定义机器人 Webhook token',
  },
  {
    key: 'openrouter_api_key',
    label: 'AI Review Key (OpenRouter)',
    placeholder: 'sk-xxxx',
    description: 'AI Review 所使用的 OpenRouter API Key',
  },
  {
    key: 'robot_reply_url',
    label: 'Review 机器人 Reply URL',
    placeholder: 'https://example.com/reply',
    description: '机器人回调或通知地址',
  },
]

export default function SettingsPage() {
  const [settings, setSettings] = useState<SettingDto[]>([])
  const [values, setValues] = useState<Record<string, string>>({})
  const [loading, setLoading] = useState(true)
  const [savingKey, setSavingKey] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [toast, setToast] = useState<string>('')

  useEffect(() => {
    loadSettings()
  }, [])

  const loadSettings = async () => {
    setLoading(true)
    setError(null)
    try {
      const { items } = await fetchSettings()
      setSettings(items)
      const nextValues: Record<string, string> = {}
      items.forEach((item) => {
        nextValues[item.key] = formatValue(item.value)
      })
      setValues(nextValues)
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setLoading(false)
    }
  }

  const handleChange = (key: string, value: string) => {
    setValues((prev) => ({ ...prev, [key]: value }))
  }

  const handleSave = async (key: string) => {
    setSavingKey(key)
    setToast('')
    try {
      const saved = await updateSetting(key, values[key] ?? '', findDescription(key))
      setSettings((prev) => {
        const next = prev.filter((item) => item.key !== key)
        return [...next, saved]
      })
      setToast('已保存')
    } catch (err) {
      alert(`保存失败：${(err as Error).message}`)
    } finally {
      setSavingKey(null)
    }
  }

  const extraSettings = settings.filter((item) => !KNOWN_FIELDS.some((field) => field.key === item.key))

  return (
    <section>
      <div className="card section-card">
        <header className="section-header">
          <div>
            <p className="eyebrow">系统</p>
            <h1>配置中心</h1>
            <p>维护仓库地址、review 服务地址等关键参数</p>
          </div>
          <button type="button" onClick={loadSettings}>刷新</button>
        </header>

        {toast && <div className="toast">{toast}</div>}

        <div className="settings-grid">
          {loading ? (
            <SettingsSkeleton />
          ) : error ? (
            <p className="error">{error}</p>
          ) : (
            <>
              {KNOWN_FIELDS.map((field) => {
              const current = settings.find((item) => item.key === field.key)
              const updatedAtLabel = current ? new Date(current.updatedAt).toLocaleString() : '尚未保存'
              return (
                <div className="setting-card" key={field.key}>
                  <div>
                    <p className="small muted">{field.key}</p>
                    <h3>{field.label}</h3>
                    <p className="muted small">{field.description}</p>
                    <p className="muted small">上次更新：{updatedAtLabel}</p>
                  </div>
                  <input
                    value={values[field.key] ?? ''}
                    placeholder={field.placeholder}
                    onChange={(event) => handleChange(field.key, event.target.value)}
                  />
                  <div className="setting-actions">
                    <button
                      type="button"
                      className="primary"
                      onClick={() => handleSave(field.key)}
                      disabled={savingKey === field.key}
                    >
                      {savingKey === field.key ? '保存中…' : '保存'}
                    </button>
                  </div>
                </div>
              )
            })}
            </>
          )}
        </div>
      </div>

      {extraSettings.length > 0 && (
        <div className="card">
          <h2>其它设置</h2>
          <ul className="settings-list">
            {extraSettings.map((setting) => (
              <li key={setting.key}>
                <strong>{setting.key}</strong>
                <div>{formatValue(setting.value) || '—'}</div>
                {setting.description && <div className="muted small">{setting.description}</div>}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  )
}

function findDescription(key: string) {
  return KNOWN_FIELDS.find((field) => field.key === key)?.description
}

function formatValue(value: unknown): string {
  if (value === null || value === undefined) return ''
  if (typeof value === 'string') return value
  try {
    return JSON.stringify(value)
  } catch {
    return String(value)
  }
}

function SettingsSkeleton() {
  return (
    <>
      {Array.from({ length: KNOWN_FIELDS.length }).map((_, index) => (
        <div key={index} className="setting-card skeleton-block" style={{ height: 140 }} />
      ))}
    </>
  )
}
