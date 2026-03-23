import 'dotenv/config'
import mysql from 'mysql2/promise'

type TableRow = Record<string, string>

async function main() {
  const databaseUrl = process.env.DATABASE_URL
  if (!databaseUrl) {
    throw new Error('DATABASE_URL is not set in the environment')
  }

  const pool = mysql.createPool({
    uri: databaseUrl,
    connectionLimit: 1,
    namedPlaceholders: true,
  })

  try {
    const [tables] = await pool.query<TableRow[]>('SHOW FULL TABLES')
    if (tables.length === 0) {
      console.log('No tables found in the database.')
      return
    }

    const tableKey = Object.keys(tables[0]).find((key) => key.startsWith('Tables_in_'))
    if (!tableKey) {
      throw new Error('Unexpected SHOW FULL TABLES result format')
    }

    console.log('Tables in database:')
    console.log('--------------------')

    for (const row of tables) {
      const tableName = row[tableKey]
      const tableType = row['Table_type'] ?? 'BASE TABLE'
      console.log(`• ${tableName} (${tableType})`)

      const [sample] = await pool.query<Record<string, unknown>[]>(
        `SELECT * FROM \`${tableName}\` LIMIT 5`
      )
      if (sample.length === 0) {
        console.log('  (no rows)')
      } else {
        console.dir(sample, { depth: null })
      }
      console.log('')
    }
  } finally {
    await pool.end()
  }
}

main().catch((error) => {
  console.error('Failed to inspect database:', error)
  process.exitCode = 1
})
