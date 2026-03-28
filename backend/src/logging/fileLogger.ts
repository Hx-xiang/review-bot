import fs from 'node:fs'
import path from 'node:path'

type WritableWrite = typeof process.stdout.write

let restoreWrites: (() => void) | undefined

function formatDatePart(value: number): string {
  return String(value).padStart(2, '0')
}

function formatLocalDate(date: Date): string {
  return [
    date.getFullYear(),
    formatDatePart(date.getMonth() + 1),
    formatDatePart(date.getDate()),
  ].join('-')
}

export function resolveDefaultLogDir(cwd = process.cwd()): string {
  return path.resolve(cwd, '..', 'logs')
}

export function getDailyLogFilePath(logDir: string, date = new Date()): string {
  return path.join(logDir, `${formatLocalDate(date)}.log`)
}

export function appendToDailyLog(logDir: string, chunk: string | Uint8Array, date = new Date()): void {
  fs.mkdirSync(logDir, { recursive: true })
  fs.appendFileSync(getDailyLogFilePath(logDir, date), chunk)
}

function mirrorWrite(
  originalWrite: WritableWrite,
  logDir: string,
): WritableWrite {
  return function patchedWrite(this: typeof process.stdout, chunk: Parameters<WritableWrite>[0], ...rest: unknown[]) {
    try {
      appendToDailyLog(logDir, typeof chunk === 'string' ? chunk : Buffer.from(chunk))
    } catch {
      // Logging persistence must not break the main process.
    }

    return originalWrite.call(this, chunk, ...(rest as []))
  }
}

export function installProcessLogMirroring(options?: { logDir?: string }): void {
  if (restoreWrites) return

  const logDir = options?.logDir ?? resolveDefaultLogDir()
  const originalStdoutWrite = process.stdout.write.bind(process.stdout)
  const originalStderrWrite = process.stderr.write.bind(process.stderr)

  process.stdout.write = mirrorWrite(originalStdoutWrite, logDir)
  process.stderr.write = mirrorWrite(originalStderrWrite, logDir)

  restoreWrites = () => {
    process.stdout.write = originalStdoutWrite
    process.stderr.write = originalStderrWrite
    restoreWrites = undefined
  }
}

export function resetProcessLogMirroringForTests(): void {
  restoreWrites?.()
}
