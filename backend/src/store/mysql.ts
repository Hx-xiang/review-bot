import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)

export function createMysqlPool(databaseUrl: string) {
  const mysql = require('mysql2/promise') as typeof import('mysql2/promise')
  return mysql.createPool({
    uri: databaseUrl,
    connectionLimit: 10,
    namedPlaceholders: true,
  })
}

export async function createMysqlDb(databaseUrl: string) {
  const pool = createMysqlPool(databaseUrl)
  const [{ drizzle }, schema] = await Promise.all([
    import('drizzle-orm/mysql2'),
    import('./schema.js'),
  ])
  const db = drizzle(pool, { schema, mode: 'default' })
  return { pool, db }
}
