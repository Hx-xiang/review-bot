import { describe, it, expect } from 'vitest'
import { loadConfig } from '../src/config.js'

const BASE_ENV = {
  GITLAB_BASE_URL: 'https://gitlab.example.com',
  GITLAB_TOKEN: 'glpat-test-token',
  DINGTALK_APP_KEY: 'app-key-123',
  DINGTALK_APP_SECRET: 'app-secret-456',
}

describe('loadConfig', () => {
  it('缺少 GITLAB_BASE_URL 时抛错', () => {
    const env = { ...BASE_ENV, GITLAB_BASE_URL: '' }
    expect(() => loadConfig(env)).toThrow('GITLAB_BASE_URL')
  })

  it('缺少 GITLAB_TOKEN 时抛错', () => {
    const env = { ...BASE_ENV, GITLAB_TOKEN: '' }
    expect(() => loadConfig(env)).toThrow('GITLAB_TOKEN')
  })

  it('所有必填变量存在时返回正确配置', () => {
    const config = loadConfig(BASE_ENV)
    expect(config.gitlabBaseUrl).toBe('https://gitlab.example.com')
    expect(config.gitlabToken).toBe('glpat-test-token')
    expect(config.dingtalkAppKey).toBe('app-key-123')
    expect(config.dingtalkAppSecret).toBe('app-secret-456')
    expect(config.gitlabCommentMode).toBe('off')
    expect(config.port).toBe(3000)
  })
})
