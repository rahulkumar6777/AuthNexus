# Identra threat model

Scope is signup, password login and browser session management. The audit fixture uses a loopback HTTP listener, a dedicated MongoDB replica-set database, and simulated SMTP.

## Public attack surface

| Method | Path | Trust decision and data |
| --- | --- | --- |
| GET | /api/v1/health | Public service and database readiness status |
| GET | /api/v1/auth/legal | Public policy versions |
| POST | /api/v1/auth/signup/send-otp | Normalizes email, consults IP and email quotas, persists OTP digest, sends email |
| POST | /api/v1/auth/signup/resend-otp | Uses the same send controls and replaces the active challenge |
| POST | /api/v1/auth/signup/verify-otp | Checks OTP, attempt budget and expiry, then returns a signup token |
| POST | /api/v1/auth/register | Validates signup proof and legal versions, commits account and token use together |
| POST | /api/v1/auth/login | Checks origin and request header, shared budgets, credentials and account eligibility |
| GET | /api/v1/auth/me | Returns an allowlisted profile and session-bound CSRF value |
| GET | /api/v1/auth/sessions | Returns active sessions belonging to the authenticated account |
| POST | /api/v1/auth/logout | Revokes the current session after origin and CSRF checks |
| POST | /api/v1/auth/logout-all | Advances the account session version and clears the current cookie |
| POST | /api/v1/auth/logout-others | Advances the account session version and carries the current session forward |
| DELETE | /api/v1/auth/sessions/:sessionId | Confirms ownership and revokes one session |

Express and CORS also handle implicit HEAD for GET routes and preflight OPTIONS. Account edits, administrator routes, recovery, MFA enrollment, discovery, OAuth and OIDC endpoints are future scope.

## Trust boundaries

- The client supplies every request value. Request validation projects strict shapes. Account status, verification timestamps, role and identifiers come from server-side logic.
- The proxy and API boundary determines client IP and transport security. The application defaults to the socket peer. Deployment configuration must establish the canonical host, HTTPS, and client identity.
- The mailbox and SMTP relay see the OTP. Successful verification proves control of that mailbox at the time of verification. It does not establish legal identity or an authentication assurance level.
- MongoDB stores the email, OTP HMAC, signup-token digest and expiry, user profile and Argon2id password hash. The API process holds the HMAC and SMTP secrets. Treat database writes, backups, runtime configuration, and observability access as privileged.
- The registration response carries profile data and the verification response carries an intentional one-time bearer credential. Client, transport, gateway and telemetry handling must protect both.
- Production ingress authenticates the immediate network peer by address and requires canonical forwarded fields. The backend trusts that peer to overwrite forwarded headers. Public TLS termination, network isolation and frontend CSP are deployment controls.
- The session cookie crosses only the browser/Identra boundary. MongoDB holds a digest, public identifier, authentication time and methods, expiry and version. State-changing methods enforce exact origin and a session-bound CSRF token. Session ownership comes from the authenticated account rather than client-supplied account IDs.
- Abuse counters use keyed identifiers and short TTLs. Security events carry coarse device labels and bounded retention. Notification recipients come from the authenticated account, with separate atomic limits by alert category.

## STRIDE assessment

| Threat | Controls observed | Residual risk or deployment requirement |
| --- | --- | --- |
| Spoofing | OTP HMAC bound to email, random purpose-bound signup token, explicit expiry | Mailbox compromise or intercepted mail. Sender authentication and TLS are operational controls. |
| Tampering | Strict Zod request shapes, conditional OTP writes, unique indexes, transactional token consumption | A privileged database writer can alter trust records. Use restricted service roles and protect backups. |
| Repudiation | Verification and legal timestamps, structured login and session events | Correlate outcomes across ingress and application telemetry while excluding credential bodies and cookies. |
| Information disclosure | Generic verification and send messages, response allowlist, no-store on auth responses, safe SMTP failure logging | Timing, mail metadata, user profile data, trace collection, and readiness disclosure need deployment review. Duplicate conflicts are returned only after mailbox proof. |
| Denial of service | IP/email limits, cooldown, attempt budget, body limit and bounded password hashing | Fixed IP windows, per-process registration and global counters, SMTP concurrency, database growth, and targeted lockouts need edge controls and capacity tests. |
| Elevation of privilege | Server assigns role, status, verification timestamp and user ID. No privileged HTTP routes are mounted. | Future session and authorization middleware must enforce account status, tenant isolation, privilege boundaries and revocation. |

## Future OAuth and OIDC scope

When those endpoints exist, verify exact redirect-URI matching, Authorization Code with PKCE, issuer and audience validation, nonce, signing key rotation, client authentication, token replay defenses, and session revocation against the protocol requirements. [RFC 9700](https://www.rfc-editor.org/rfc/rfc9700.html) · [OpenID Connect Core](https://openid.net/specs/openid-connect-core-1_0.html)
