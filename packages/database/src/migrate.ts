import { migrate } from 'drizzle-orm/node-postgres/migrator'
import { settings } from '@krikbuzz/config'
import { connectDatabase } from './index'
const { pool, db } = connectDatabase(settings().DATABASE_URL)
try {
  await migrate(db, { migrationsFolder: 'packages/database/migrations' })
  console.log('Database migrations applied')
} finally {
  await pool.end()
}
