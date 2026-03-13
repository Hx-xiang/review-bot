import Database from 'better-sqlite3'

export function createDb(path: string): Database.Database {
  const db = new Database(path)
  db.pragma('journal_mode = WAL')
  db.exec(`
    CREATE TABLE IF NOT EXISTS tasks (
      id         TEXT PRIMARY KEY,
      key        TEXT UNIQUE NOT NULL,
      status     TEXT NOT NULL DEFAULT 'queued',
      mr_url     TEXT NOT NULL,
      result     TEXT,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    )
  `)
  return db
}
