import { drizzle } from 'drizzle-orm/mysql2'
import mysql from 'mysql2/promise'
import * as schema from './schema.js'

export function createMysqlPool(databaseUrl: string) {
  return mysql.createPool({
    uri: databaseUrl,
    connectionLimit: 10,
    namedPlaceholders: true,
  })
}

export function createMysqlDb(databaseUrl: string) {
  const pool = createMysqlPool(databaseUrl)
  const db = drizzle(pool, { schema, mode: 'default' })
  return { pool, db }
}
