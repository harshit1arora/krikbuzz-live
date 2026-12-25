import Fastify from 'fastify'
import helmet from '@fastify/helmet'
import { failure, readiness, type Readiness } from '@krikbuzz/shared'
export function createApp(check: () => Promise<Omit<Readiness, 'status'>>, level = 'silent') {
  const app = Fastify({
    bodyLimit: 10240,
    logger: { level, redact: ['req.headers.authorization', 'req.headers.cookie'] },
  })
  app.register(helmet)
  app.setNotFoundHandler((_req, res) => res.code(404).send(failure('NOT_FOUND', 'Route not found')))
  app.setErrorHandler((err, req, res) => {
    const status =
      err instanceof Error && 'statusCode' in err && typeof err.statusCode === 'number'
        ? err.statusCode
        : 500
    if (status >= 500) req.log.error({ requestId: req.id }, 'Request failed')
    return res
      .code(status)
      .send(
        failure(
          status >= 500 ? 'INTERNAL_ERROR' : 'INVALID_INPUT',
          status >= 500 ? 'Service error' : 'Invalid request',
        ),
      )
  })
  app.get('/api/health', () => ({ status: 'ok' }))
  app.get('/api/ready', async (_, res) => {
    const services = await check()
    const status = !services.database
      ? 'unavailable'
      : services.redis && services.worker
        ? 'ok'
        : 'degraded'
    return res
      .code(services.database ? 200 : 503)
      .header('Cache-Control', 'no-store')
      .send(readiness.parse({ ...services, status }))
  })
  return app
}
