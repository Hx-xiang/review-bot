import { NavLink } from 'react-router-dom'
import { useEffect, useState, type ReactNode } from 'react'

interface LayoutProps {
  children: ReactNode
}

const navItems = [
  { label: '仪表盘', to: '/dashboard' },
  { label: 'Review 任务', to: '/tasks' },
  { label: '配置中心', to: '/settings' },
]

const THEME_KEY = 'admin-theme'

type ThemeMode = 'light' | 'dark'

export default function Layout({ children }: LayoutProps) {
  const [theme, setTheme] = useState<ThemeMode>(() =>
    (localStorage.getItem(THEME_KEY) as ThemeMode | null) ?? 'light',
  )

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme)
    localStorage.setItem(THEME_KEY, theme)
  }, [theme])

  const toggleTheme = () => {
    setTheme((prev) => (prev === 'light' ? 'dark' : 'light'))
  }

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="brand">
          <span className="brand-pill">Review Bot</span>
          <p>后台控制中心</p>
        </div>
        <div className="header-right">
          <nav className="nav-links">
            {navItems.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}
              >
                {item.label}
              </NavLink>
            ))}
          </nav>
          <button type="button" className="theme-toggle" onClick={toggleTheme}>
            {theme === 'light' ? '🌙' : '☀️'}
          </button>
        </div>
      </header>
      <main className="content">{children}</main>
    </div>
  )
}
