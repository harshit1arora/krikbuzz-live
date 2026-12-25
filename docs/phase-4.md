# Phase 4 · Accounts and permissions

## Walkthrough

Open [the account page](http://127.0.0.1:4380) and choose Create account. Enter a display name, an email and a password of 8–128 characters. Use a unique test password for this local deployment. Choose a profile symbol and edit the name, save, then reload. A theme change persists independently of sign-in. The footer opens the [system dashboard](http://127.0.0.1:4380/#status). Sign out to revoke the current browser session.

## Admin provisioning

No default admin credentials are included. On the local Docker host, run the following from the project root in PowerShell 7 to create a new administrator when needed.

```powershell
./infrastructure/create-admin.ps1
```

The script prompts for the password without echoing it and pipes a JSON object into the container. The seed command rejects existing email addresses and cannot promote a fan. Admins can open the [operations console](phase-12.md) from the profile to inspect node activity and simulator health. The Phase 5 simulator now accepts audited admin requests. Production onboarding, recovery email, email ownership verification, and MFA are outside this local phase.

## HTTP interface

Use the web origin for all browser calls. Every response from the account plugin disables caching. Authentication failures use the shared error envelope.

| Route                          | Behavior                                                                                                                      |
| ------------------------------ | ----------------------------------------------------------------------------------------------------------------------------- |
| POST /api/auth/signup          | JSON name, email and password. 201 with token and user. Normalizes email, ignores submitted role, returns 409 for duplicates. |
| POST /api/auth/login           | JSON email and password. 200 with token and user or 401 for invalid credentials.                                              |
| POST /api/auth/refresh         | Refresh cookie and same-origin request. Rotates the cookie in one SQL statement. A stale cookie returns 401.                  |
| POST /api/auth/logout          | Revokes the session for this cookie, clears it, returns 204.                                                                  |
| GET /api/auth/me               | Bearer token required. Returns the current account.                                                                           |
| PATCH /api/auth/me             | Bearer token plus name and avatar. Rejects unknown fields including role and email.                                           |
| GET /api/debug/stats           | Admin only. Returns node, uptime and database connection count.                                                               |
| POST /api/matches/:id/simulate | 401 for guests, 403 for fans, 202 for valid administrator commands.                                                           |

## Session model

- Access tokens are HS256 JWTs with a 15-minute maximum lifetime. The client keeps access tokens in memory and refreshes on reload or a protected 401. Each protected call checks session status, expiry and role in PostgreSQL.
- A random opaque refresh value lives in a SameSite Strict, HttpOnly cookie scoped to /api/auth. Store only its SHA-256 digest. Rotate on use without extending the original 24-hour limit. Sign-out revokes the current session across both API nodes. Additional browsers have independent sessions.
- Cookie mutations require an allowed Origin or, for clients omitting Origin, the X-Krikbuzz header set to web. Cross-site requests are rejected. No cross-origin credential access is configured.
- Local Compose allows only loopback web origins and uses HTTP. For a public deployment, terminate HTTPS, set WEB_ORIGINS to an explicit list of HTTPS origins only so Secure is enabled, and inject a shared randomly generated JWT_SECRET of at least 32 bytes through the deployment secret manager. Never reuse the sample database credentials. Keep APIs private behind a trusted gateway that overwrites forwarded addresses.
- Compose generates the local signing key in a named volume shared by the API replicas. The local development server uses the ignored .session-key file. Replacing the key invalidates bearer tokens. Revoking database sessions also invalidates refresh cookies.
- Argon2id uses 19 MiB, two iterations and one lane. A process handles at most four simultaneous password operations. Redis allows ten signup/login attempts per client IP in a rolling minute across replicas. A limit returns 429 with Retry-After. Sign-in fails closed on a Redis outage. Review these settings against real capacity before deployment.
- References include the [OWASP password storage guidance](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html) and [CSRF guidance](https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html).

## Verification

Run npm run check, npm run test:integration and npm run smoke with the setup described in the root README. The identity suite starts two API listeners with shared PostgreSQL and Redis. It uses a temporary fixture and verifies authorization, normalization, hashing, avatar updates, expiry, concurrency, revocation and rate limits. Only the random fixture created by the suite is cleaned up. The test modifies its own account role inside the test database. Never run integration tests against production.
