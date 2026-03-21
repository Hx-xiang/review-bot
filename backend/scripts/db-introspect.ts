import 'dotenv/config'
import { sql } from 'drizzle-orm'
import { createMysqlDb } from '../src/store/mysql.js'

function getDatabaseName(connectionString: string) {
  const url = new URL(connectionString)
  const pathname = url.pathname.startsWith('/') ? url.pathname.slice(1) : url.pathname
  if (!pathname) {
    throw new Error('DATABASE_URL is missing the database name segment')
  }
  return decodeURIComponent(pathname)
}

async function main() {
  const databaseUrl = process.env.DATABASE_URL
  if (!databaseUrl) {
    throw new Error('DATABASE_URL is not set')
  }

  const schemaName = getDatabaseName(databaseUrl)
  const { db, pool } = await createMysqlDb(databaseUrl)

  try {
    const [tableRows] = await db.execute(sql`SHOW TABLES`)
    const normalizedTableRows = Array.isArray(tableRows) ? tableRows : []
    const tableColumnName = Object.keys(normalizedTableRows[0] ?? {}).find((key) => key.toLowerCase().startsWith('tables_in_'))
    const tables = tableColumnName
      ? normalizedTableRows.map((row) => row[tableColumnName as keyof typeof row] as string)
      : []

    const [columnRows] = await db.execute(sql`
      SELECT table_name, column_name, column_type, is_nullable, column_default, column_key, ordinal_position
      FROM information_schema.columns
      WHERE table_schema = ${schemaName}
      ORDER BY table_name, ordinal_position
    `)
    const columns = Array.isArray(columnRows) ? columnRows : []

    console.log(`Found ${tables.length} tables in schema ${schemaName}:`)
    for (const table of tables) {
      console.log(`\n=== ${table} ===`)
      const tableColumns = columns.filter((col) => col.table_name === table)
      for (const column of tableColumns) {
        const nullable = column.is_nullable === 'YES' ? 'NULL' : 'NOT NULL'
        const defaultValue = column.column_default === null ? '' : ` DEFAULT ${column.column_default}`
        const keyLabel = column.column_key ? ` ${column.column_key}` : ''
        console.log(`- ${column.column_name} ${column.column_type}${keyLabel} ${nullable}${defaultValue}`.trim())
      }
    }
  } finally {
    await pool.end()
  }
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
