import { authResponse, account, type AuthResponse } from '@krikbuzz/shared'
export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
    public retryAfter = 0,
  ) {
    super(message)
  }
}
export async function api(path: string, method: string, body?: unknown, token?: string) {
  const response = await fetch('/api/' + path, {
    method,
    credentials: 'same-origin',
    signal: AbortSignal.timeout(12000),
    headers: {
      'X-Krikbuzz': 'web',
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  })
  if (response.status === 204) return
  const result = await response.json()
  if (!response.ok) {
    const retry = response.headers.get('retry-after')
    throw new HttpError(
      response.status,
      retry
        ? 'Too many attempts. Try again in ' + retry + ' seconds.'
        : result?.error?.message || 'Request failed.',
      Number(retry) || 0,
    )
  }
  return result
}
// Serialize refresh and sign-out across tabs sharing a single rotating cookie.
function serialized<T>(operation: () => Promise<T>) {
  return navigator.locks ? navigator.locks.request('kb-session', operation) : operation()
}
export const login = (signup: boolean, body: unknown) =>
  serialized(async () =>
    authResponse.parse(await api(signup ? 'auth/signup' : 'auth/login', 'POST', body)),
  )
export const refresh = () =>
  serialized(async () => authResponse.parse(await api('auth/refresh', 'POST')))
export const logout = () => serialized(() => api('auth/logout', 'POST'))
export async function authorized(
  session: AuthResponse,
  path: string,
  patch?: unknown,
  method = 'PATCH',
) {
  const request = (token: string) => api(path, patch ? method : 'GET', patch, token)
  let active = session
  let result
  try {
    result = await request(session.token)
  } catch (e) {
    if (!(e instanceof HttpError) || e.status !== 401) throw e
    active = await refresh()
    if (active.user.id !== session.user.id)
      throw new HttpError(401, 'Account changed. Reload to continue.')
    result = await request(active.token)
  }
  return {
    session: { token: active.token, user: result.user ? account.parse(result.user) : active.user },
    result,
  }
}
