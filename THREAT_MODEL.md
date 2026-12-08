# Identra threat model

Scope is signup, password login, browser sessions, account recovery and the Account Center. The audit fixture uses loopback HTTP, a dedicated MongoDB replica-set database, and simulated SMTP and password screening.

## Public attack surface

| Method | Path | Trust decision and data |
| --- | --- | --- |
| GET | /api/v1/health | Public service, MongoDB and Redis readiness status |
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
| POST | /api/v1/auth/password/* | Issues and verifies recovery challenges, resets a password or checks authenticated password change |
| POST | /api/v1/auth/reauthenticate | Verifies the current password and rotates the session credential |
| GET, PATCH | /api/v1/account/profile and /preferences | Reads and edits allowlisted settings belonging to the signed-in account |
| GET, POST, DELETE | /api/v1/account/avatar | Processes bounded image data and retrieves or removes the account’s picture |
| GET | /api/v1/account/privacy and /security/activity | Reads owned policy acknowledgements and cursor-paginated activity |
| POST | /api/v1/account/email/change/*, /data-export and /delete/* | Requires recent authentication and session CSRF protection. Email change and deletion also require mailbox proof. |

Express and CORS also handle implicit HEAD for GET routes and preflight OPTIONS. Administrator routes, MFA enrollment, discovery, OAuth and OIDC endpoints are future scope.

## Trust boundaries

- Recovery, email change and deletion use independent purpose namespaces. Recovery binds a digest to the original email, account and session version. Email change and deletion additionally bind proofs to the current session. Transactional account locking serializes credential changes, challenge issuance and hard deletion.
- The password screening provider receives a five-character SHA-1 prefix only. Identra checks the suffix locally. Availability and TLS trust affect the availability of password changes. During failure, existing passwords and proofs remain valid until their original expiration.
- Avatar uploads are decoded under size, pixel and parallelism limits and normalized to WebP. The owning account retrieves images through Identra. Cloudinary stores authenticated images, while MongoDB stores the reference and cleanup queue. Existing legacy MongoDB images can be migrated.
- Redis holds transient quota counters under keyed digests. Loss or eviction of quota keys reduces request limits until the counters are rebuilt. Redis outages make regular API admission fail closed. MongoDB retains the primary authentication and account state.
- Exports are generated on demand after fresh authentication. Deletion removes live account-linked records transactionally. Backups, outbound mail and pseudonymous short-lived abuse counters follow their own retention boundaries.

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
| Denial of service | Shared Redis request budgets, MongoDB-backed login protection, cooldown, attempt budget, body limit and bounded password hashing | Fixed-window bursts, Redis memory pressure, SMTP concurrency, database growth, and targeted lockouts need edge controls and capacity tests. |
| Elevation of privilege | Server assigns role, status, verification timestamp and user ID. No privileged HTTP routes are mounted. | Future session and authorization middleware must enforce account status, tenant isolation, privilege boundaries and revocation. |

## Phase 6 tenant boundaries

The authenticated account and the requested organization cross separate trust boundaries. The database membership determines the user's role. The workspace switcher only controls navigation. The API independently checks membership, permission and resource ownership. Organization, project, member and invitation identifiers are server-generated. Project activity checks both the organization and the project.

| Threat | Controls | Residual risk |
| --- | --- | --- |
| Workspace boundary crossing | Scoped object lookups, read and write permission checks, generic unavailable responses, and a separate client component per workspace and authenticated user | A response already in progress can reflect the membership snapshot used by that request. |
| Privilege change concurrent with a write | Session/account and workspace writes serialize with revocation. Workspace operations reload membership inside the transaction. One partial unique owner index and recipient confirmation protect ownership. | High-contention writes can exhaust bounded transaction retries. Monitor failures and plan for replica-set failover. |
| Invitation theft, replay or automated opening | A digest is stored, acceptance binds the active session to the verified recipient and checks current inviter authority, and membership creation consumes the proof atomically. The browser removes the fragment and holds the token in memory. | A mailbox or browser compromise can expose the link. Verify third-party mail rewriting and exclude credential bodies from tracing. |
| Mail flooding and unbounded collection growth | Shared actor, workspace and recipient quotas, invite cooldowns, hard resource caps, bounded lists and temporary-record TTLs | Provider envelopes, reputation and service capacity need deployment monitoring. Rate limits use fixed windows and may allow bursts at boundaries. |
| Audit modification and exposure | Safe schema and response allowlists, workspace permission checks, explicit read retention and TTL cleanup | Privileged database operators can change records. Shared workspace activity can retain a deleted account's opaque actor ID until expiry. |

## Phase 7 client registration

| Threat | Controls | Residual risk |
| --- | --- | --- |
| Cross-project or tenant access | Application IDs are resolved with authorized organization and project IDs. Sensitive writes recheck role and parent state in a transaction. | In-flight management reads can finish using their authorization snapshot. |
| Secret leakage or replay | One-time issuance, no-store, AES-GCM with binding to the client, key IDs, explicit expiry and immediate replacement. | Compromise of both the database and encryption keys can expose active secrets. Keep backups and keys separated. |
| Callback abuse | Strict typed URI lists, HTTPS/loopback rules, exact strings and no backend URL fetching | Open redirects can exist at a registered callback. Prove native HTTPS ownership and validate requests at the provider before public rollout. |
| Stale managed client | Internal uncached eligibility lookup checks application and both parents. | Future protocol handlers must account for provider caching and check again before using a grant or issuing credentials. |
| Branding abuse | Bounded decoding, authenticated upload and retrieval, separate Cloudinary asset namespace and retryable cleanup | Real provider availability, retention, image-decoder updates and operational queue capacity need review. |

## OAuth and OpenID Connect execution

| Threat | Current controls | Residual boundary |
| --- | --- | --- |
| Callback substitution and code replay | Provider redirect validation, mandatory S256, client binding and conditional MongoDB consume | Relying parties own their state, nonce, session protection and callback security. |
| Session or consent substitution | Signed path-bound interaction cookies, server-validated request, central session lookup, CSRF and one-time completion | Start a new interaction after account changes or interrupted submissions. |
| Stale or over-scoped grants | Client configuration versions, parent epochs, account eligibility and session version checks, and provider scope filters | Existing signed ID Tokens remain verifiable until expiry. Independent resource-server authorization remains future work. |
| Secret leakage | Separate key file, HMAC-derived record lookup keys, encrypted state, opaque tokens and log minimization | Protect signing and state keys, MongoDB backups and operational debugging. |
| Dependency failure | Shared fail-closed Redis admission and MongoDB authorization reads | After a partial failure a valid code can be spent without a token response. Plan recovery and failover monitoring. |

## Single sign-on and factors

| Threat | Current controls | Residual boundary |
| --- | --- | --- |
| Account substitution across relying parties | Interactions show only a current authenticated account, bind that account and browser session to the provider interaction, and require fresh proof on account switch. | Returning to a stale interaction may require restarting it at the relying party. |
| Consent reuse across clients or accounts | Separate grant ownership, explicit incremental consent, validated scopes, one-use interaction claim and owner-only revocation. | Relying parties may retain data and their own authenticated sessions after revocation. |
| Password compromise or reset bypass | Password produces a pending challenge on enrolled accounts. Factor completion consumes it transactionally before session issuance. | TOTP and recovery codes can be phished. Recovery codes are single-use and reduce available assurance. |
| Factor replay or theft | TOTP replay tracking, one-time HMAC-protected recovery codes, verified WebAuthn origin, RP ID and user verification, explicit expiry and bound challenges. | Compromise of both MongoDB and the MFA encryption key endangers enrolled TOTP. An RP hostname change may require passkey reenrollment. |
| Misleading security status or credential management | The MFA status endpoint separates enforced password policy from enrolled factors. Credential rename is account-owned and CSRF-protected. Factor setup cancellation removes the pending challenge while preserving the existing factor. | Device type describes the observed WebAuthn credential class. It cannot identify a specific authenticator device or establish physical possession. |
| Stale assurance on privileged operations | Central `amr` and `authTime` govern step-up, OAuth rechecks assurance, and factor changes advance session generation. | Govern which relying-party operations require particular assurance values. |
| Lockout or service unavailability | Redis quotas, bounded deadlines, durable MongoDB challenges, transaction rollback, separate essential notices and fail-closed authentication. | Exercise production failover, clock drift, proxy isolation and controlled recovery of the MFA key. |
| Recovery code disclosure | Fresh codes render in the authorized one-time view, and disclosure clears on navigation. Ordinary reads return counts and issuance metadata. | Explicit copy and download move recovery material into the user's clipboard or files. Their storage and onward sharing are outside Identra's control. |
