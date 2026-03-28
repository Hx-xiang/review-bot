import { describe, it, expect } from 'vitest'
import { loadConfig } from '../src/config.js'

const BASE_ENV = {
  GITLAB_BASE_URL: 'https://gitlab.example.com',
  GITLAB_TOKEN: 'glpat-test-token',
  DATABASE_URL: 'mysql://user:pass@127.0.0.1:3306/review_bot',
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

  it('缺少 DATABASE_URL 时抛错', () => {
    const env = { ...BASE_ENV, DATABASE_URL: '' }
    expect(() => loadConfig(env)).toThrow('DATABASE_URL')
  })

  it('所有必填变量存在时返回正确配置', () => {
    const config = loadConfig(BASE_ENV)
    expect(config.gitlabBaseUrl).toBe('https://gitlab.example.com')
    expect(config.gitlabToken).toBe('glpat-test-token')
    expect(config.directDingtalkAppKey).toBeUndefined()
    expect(config.directDingtalkAppSecret).toBeUndefined()
    expect(config.databaseUrl).toBe('mysql://user:pass@127.0.0.1:3306/review_bot')
    expect(config.gitlabCommentMode).toBe('off')
    expect(config.port).toBe(17001)
  })

  it('开启直连 stream 时要求专用机器人凭证', () => {
    expect(() => loadConfig({
      ...BASE_ENV,
      DIRECT_DINGTALK_STREAM_ENABLED: 'on',
    })).toThrow('DIRECT_DINGTALK_APP_KEY')
  })

  it('开启直连 stream 时加载专用机器人凭证', () => {
    const config = loadConfig({
      ...BASE_ENV,
      DIRECT_DINGTALK_STREAM_ENABLED: 'on',
      DIRECT_DINGTALK_APP_KEY: 'direct-app-key',
      DIRECT_DINGTALK_APP_SECRET: 'direct-app-secret',
    })

    expect(config.directDingtalkStreamEnabled).toBe(true)
    expect(config.directDingtalkAppKey).toBe('direct-app-key')
    expect(config.directDingtalkAppSecret).toBe('direct-app-secret')
  })

  it('未配置 OPENROUTER_MODEL 时默认使用 anthropic/claude-opus-4.6', () => {
    const config = loadConfig(BASE_ENV)
    expect(config.openrouterModel).toBe('anthropic/claude-opus-4.6')
  })

  it('配置 OPENROUTER_MODEL 时使用环境变量值', () => {
    const config = loadConfig({ ...BASE_ENV, OPENROUTER_MODEL: 'anthropic/claude-opus-4.6' })
    expect(config.openrouterModel).toBe('anthropic/claude-opus-4.6')
  })

  it('配置 DEEP_REVIEW_REPO_BASE_URL 时要求 ssh 基址格式', () => {
    expect(() => loadConfig({
      ...BASE_ENV,
      DEEP_REVIEW_REPO_BASE_URL: 'https://gitlab.example.com/group/repo.git',
    })).toThrow('DEEP_REVIEW_REPO_BASE_URL')
  })

  it('接受 ssh 形式的 DEEP_REVIEW_REPO_BASE_URL', () => {
    const config = loadConfig({
      ...BASE_ENV,
      DEEP_REVIEW_REPO_BASE_URL: 'git@git-ssh.example.com:',
    })

    expect(config.deepReviewRepoBaseUrl).toBe('git@git-ssh.example.com:')
  })
})
