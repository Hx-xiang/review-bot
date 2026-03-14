import type Database from 'better-sqlite3'
import { createDb } from './db.js'

export type TaskStatus = 'queued' | 'running' | 'success' | 'failed' | 'stale'

export interface Task {
  id: string
  key: string
  status: TaskStatus
  mrUrl: string
  result?: object
  createdAt: number
  updatedAt: number
  senderId?: string
  conversationId?: string
}

interface TaskRow {
  id: string
  key: string
  status: string
  mr_url: string
  result: string | null
  created_at: number
  updated_at: number
  sender_id: string | null
  conversation_id: string | null
}

function rowToTask(row: TaskRow): Task {
  return {
    id: row.id,
    key: row.key,
    status: row.status as TaskStatus,
    mrUrl: row.mr_url,
    result: row.result ? (JSON.parse(row.result) as object) : undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    senderId: row.sender_id ?? undefined,
    conversationId: row.conversation_id ?? undefined,
  }
}

export function createTaskRepo(db: Database.Database) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS tasks (
      id         TEXT PRIMARY KEY,
      key        TEXT UNIQUE NOT NULL,
      status     TEXT NOT NULL DEFAULT 'queued',
      mr_url     TEXT NOT NULL,
      result     TEXT,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      sender_id  TEXT
    )
  `)

  // Migration: add sender_id to existing tables that lack the column
  try { db.exec(`ALTER TABLE tasks ADD COLUMN sender_id TEXT`) } catch { /* already exists */ }
  // Migration: add conversation_id
  try { db.exec(`ALTER TABLE tasks ADD COLUMN conversation_id TEXT`) } catch { /* already exists */ }

  const stmtInsert = db.prepare<[string, string, string, number, number, string | null, string | null]>(`
    INSERT OR IGNORE INTO tasks (id, key, mr_url, created_at, updated_at, sender_id, conversation_id)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `)

  const stmtFindByKey = db.prepare<[string]>(`
    SELECT * FROM tasks WHERE key = ?
  `)

  const stmtFindById = db.prepare<[string]>(`
    SELECT * FROM tasks WHERE id = ?
  `)

  const stmtUpdateStatus = db.prepare<[string, string | null, number, string]>(`
    UPDATE tasks SET status = ?, result = ?, updated_at = ? WHERE id = ?
  `)

  const stmtDeleteByKey = db.prepare<[string]>(`
    DELETE FROM tasks WHERE key = ?
  `)

  function createTask(mrUrl: string, key: string, senderId?: string, conversationId?: string): Task {
    const existing = stmtFindByKey.get(key) as TaskRow | undefined
    if (existing) return rowToTask(existing)

    const id = crypto.randomUUID()
    const now = Date.now()
    stmtInsert.run(id, key, mrUrl, now, now, senderId ?? null, conversationId ?? null)
    return rowToTask(stmtFindById.get(id) as TaskRow)
  }

  function findByKey(key: string): Task | undefined {
    const row = stmtFindByKey.get(key) as TaskRow | undefined
    return row ? rowToTask(row) : undefined
  }

  function updateStatus(id: string, status: TaskStatus, result?: object): void {
    const now = Date.now()
    const resultJson = result !== undefined ? JSON.stringify(result) : null
    stmtUpdateStatus.run(status, resultJson, now, id)
  }

  function getTask(id: string): Task | undefined {
    const row = stmtFindById.get(id) as TaskRow | undefined
    return row ? rowToTask(row) : undefined
  }

  const stmtListQueued = db.prepare(`
    SELECT * FROM tasks WHERE status = 'queued' ORDER BY created_at ASC LIMIT 10
  `)

  function listQueued(): Task[] {
    const rows = stmtListQueued.all() as TaskRow[]
    return rows.map(rowToTask)
  }

  function deleteByKey(key: string): void {
    stmtDeleteByKey.run(key)
  }

  return { createTask, findByKey, updateStatus, getTask, listQueued, deleteByKey }
}
