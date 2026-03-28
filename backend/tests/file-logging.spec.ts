import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  appendToDailyLog,
  getDailyLogFilePath,
  installProcessLogMirroring,
  resetProcessLogMirroringForTests,
} from '../src/logging/fileLogger.js'

describe('file logger', () => {
  afterEach(() => {
    resetProcessLogMirroringForTests()
    vi.restoreAllMocks()
  })

  it('writes to logs/<yyyy-mm-dd>.log', () => {
    const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), 'file-logger-'))
    const date = new Date('2026-03-28T10:11:12+08:00')

    appendToDailyLog(rootDir, 'hello world\n', date)

    const filePath = getDailyLogFilePath(rootDir, date)
    expect(path.basename(filePath)).toBe('2026-03-28.log')
    expect(fs.readFileSync(filePath, 'utf8')).toBe('hello world\n')
  })

  it('mirrors stdout and stderr writes into the same daily log file', () => {
    const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), 'file-logger-'))
    const stdoutSpy = vi.spyOn(process.stdout, 'write')
    const stderrSpy = vi.spyOn(process.stderr, 'write')

    installProcessLogMirroring({ logDir: rootDir })

    process.stdout.write('stdout line\n')
    process.stderr.write('stderr line\n')

    const content = fs.readFileSync(getDailyLogFilePath(rootDir), 'utf8')
    expect(content).toContain('stdout line\n')
    expect(content).toContain('stderr line\n')
    expect(stdoutSpy).toHaveBeenCalled()
    expect(stderrSpy).toHaveBeenCalled()
  })
})
