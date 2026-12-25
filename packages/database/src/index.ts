import pg from 'pg'
import { drizzle } from 'drizzle-orm/node-postgres'
import * as schema from './schema'
export function connectDatabase(connectionString: string) {
  const pool = new pg.Pool({
    connectionString,
    max: 8,
    connectionTimeoutMillis: process.env.RENDER ? 15000 : 2000,
    query_timeout: 3000,
    idleTimeoutMillis: 15000,
  })
  const db = drizzle(pool, { schema })
  return { pool, db }
}
