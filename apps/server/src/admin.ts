import { settings } from '@krikbuzz/config'
import { connectDatabase } from '@krikbuzz/database'
import { signupInput } from '@krikbuzz/shared'
import { passwordHash } from './security'
// Read from a local pipe. No password in process arguments or console output.
let input = ''
for await (const part of process.stdin) input += part
async function seed() {
  const data = signupInput.parse(JSON.parse(input))
  const { pool } = connectDatabase(settings().DATABASE_URL)
  try {
    const result = await pool.query(
      "INSERT INTO users(email,name,password_hash,role) VALUES ($1,$2,$3,'admin') ON CONFLICT DO NOTHING",
      [data.email, data.name, await passwordHash(data.password)],
    )
    if (!result.rowCount) throw Error()
    console.log('Admin created.')
  } finally {
    await pool.end()
  }
}
seed().catch(() => {
  console.error(
    'Admin creation failed. Check the database and provide a valid name, new email and 8–128 character password. Existing accounts cannot be promoted here.',
  )
  process.exitCode = 1
})
