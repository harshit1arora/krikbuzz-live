import 'dotenv/config'
import { z } from 'zod'
const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  HOST: z.string().min(1).default('127.0.0.1'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4300),
  LOG_LEVEL: z.enum(['silent', 'error', 'warn', 'info', 'debug']).default('info'),
  DATABASE_URL: z
    .string()
    .url()
    .regex(/^postgres(ql)?:\/\//),
  REDIS_URL: z
    .string()
    .url()
    .regex(/^rediss?:\/\//),
})
export function settings(env: Record<string, string | undefined> = process.env) {
  const result = schema.safeParse(env)
  if (!result.success)
    throw new Error(
      'Invalid configuration for ' +
        [...new Set(result.error.issues.map((i) => i.path.join('.')))].join(', '),
    )
  return result.data
}
