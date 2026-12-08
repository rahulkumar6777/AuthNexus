# Identra project status

## Implemented

- Backend health, legal version and verified registration APIs. MongoDB transactions create the user and consume the signup token together.
- Email verification, resend and shared signup rate limits. SMTP delivery uses Nodemailer, and registration stores Argon2id password hashes.
- React signup pages for email, OTP, profile and confirmation. The frontend includes original Identra branding, self-hosted Geist, light and dark themes, versioned legal acceptance, and optional profile details.
- The verification screen uses one accessible input with a six-slot presentation. Registration keeps credentials and entered values in memory and clears credentials when the flow ends. A refresh starts a new signup flow.
- Vite proxies same-origin API requests in local development. Production hosting must forward the API prefix and serve the client-side route fallback.
- See the [security audit](SECURITY_AUDIT.md) for reviewed backend controls and deployment risks.

## Phase 3

- Email/password login enforces verified and active accounts, uses Argon2id with opportunistic rehash, and keeps session issuance and successful-login state in one transaction. Login budgets are MongoDB-backed by IP, email, and IP/email pair. Login and registration share a bounded Argon2 queue.
- Login and session APIs live under `/api/v1/auth`. `POST /login`, `GET /me`, and `GET /sessions` support the sign-in and account screens. `POST /logout`, `POST /logout-all`, `POST /logout-others`, and `DELETE /sessions/:sessionId` perform authenticated revocation.
- MongoDB adds `authsessions`, `loginthrottles` and `securityevents`. The session indexes enforce unique public identifiers and credential digests. TTL manages retention. Expiry checks, account status, password-change time and session version govern access.
- The session record carries `authTime` and `amr: ["pwd"]` for future identity flows. Rotation and password reauthentication are internal services. Notifications are optional for unfamiliar devices and essential for suspicious successful sign-in and account-wide logout, with separate claims and cooldowns.
- The React app includes sign-in with Remember Me and active-session controls. It uses host-only cookies, in-memory CSRF state, cross-tab notifications and session revalidation on browser navigation.
- Verified 17 backend tests and the Chromium signup-to-logout flow. Lint, production build and both dependency audits passed. See the [security audit](SECURITY_AUDIT.md) for results and scope limits.

## Verification workflow

Run tests before completing changes. Record the results in this status file or the security audit, then remove the test files, fixtures, scripts, dependencies and standalone reports added solely for that verification.

## Phases 4 and 5

- Password recovery uses purpose-bound email OTPs, cooldown and attempt budgets, and single-use reset credentials. Reset and signed-in password change update the hash, invalidate all sessions and outstanding account proofs, and record a security event in one transaction. Users sign in again after either operation.
- Recent password confirmation rotates the existing session and CSRF token. Email change requires codes sent to the old and new inboxes before updating the email, retaining the permanent user ID and ending existing sessions.
- The Account Center provides profile and preferences editing, authenticated avatars, devices and sessions, security activity, privacy export, and OTP-verified immediate deletion. Optional usernames and separate names are editable only after signup.
- MongoDB adds `accountchallenges` with expiration and account lookup indexes, and `accountavatars` with one WebP per account. The User collection enforces unique populated usernames through its partial unique index. Activity pagination uses a compound account/time index.
- Password recovery uses `/api/v1/auth/password/*` and reauthentication uses `/api/v1/auth/reauthenticate`. Profile, avatar, preferences, activity, email change, data export and deletion live under `/api/v1/account`. Existing signup, login and session endpoints retain their response formats.
- Password reset and change use a padded k-anonymous password range lookup. Provider failure pauses the password change and preserves the verification proof for a retry within its lifetime. Security notifications are rate-limited by event class.
- The backend runner reported 12 passed. The Chromium account flow, frontend lint and production build passed, and both dependency audits returned zero known vulnerabilities. See the [security audit](SECURITY_AUDIT.md) for evidence and deployment risks.

## Frontend verification

- Lint and production build passed. The frontend npm audit reported zero known vulnerabilities.
- The production build completed signup end to end in Chromium using the actual backend, an isolated MongoDB replica set, and simulated SMTP. Checks covered OTP paste and keyboard editing, resend and expiry, wrong codes, token expiry and replay rejection, profile validation, duplicate submission prevention, navigation, refresh, network interruption, rate limits, and browser storage.
- Signup screenshots cover 1920, 1440, 1024, 768, 390 and 320 pixels. Automated axe checks found no violations on the checked screens. Native mobile autofill, screen reader behavior and live inbox delivery remain unverified.

## Before public registration

- Publish the actual Terms of service and Privacy notice, then configure their public HTTPS URLs and matching backend policy versions.
- Validate the production proxy and routing configuration, distributed quotas, database access controls, SMTP deliverability, abuse monitoring and telemetry redaction.
- Validate live password screening availability and plan legacy unverified account recovery. Keep email verification scoped to proving mailbox control.

## Redis and profile picture storage

- The API, registration and verification IP limits and the account, recovery and Developer Console quotas use Redis. MongoDB remains authoritative for sessions, progressive login throttling, proof consumption and tenant records. Redis unavailability returns `503` from the API admission middleware.
- Account pictures use authenticated Cloudinary storage. Identra still checks ownership on every request and serves WebP bytes on its existing avatar route. A MongoDB cleanup queue tracks pending and orphaned provider assets. Existing MongoDB pictures remain readable and can be moved using `npm run avatars:migrate`.
- Local verification used real Redis and MongoDB, synthetic accounts and a simulated Cloudinary transport. Live provider credentials and production Redis deployment still need verification. See the [setup instructions](README.md) and [security audit](SECURITY_AUDIT.md).

## Phase 6

- `/console` uses the existing session cookie, account eligibility rules, CSRF protection and recent password verification. It provides personal and team workspaces, scoped role management, project lifecycle, organization settings and audit history. `/invitation` integrates with existing signup and login and requires explicit acceptance by the verified recipient.
- Workspace membership assigns one of four roles within a tenant. MongoDB transactions serialize security-sensitive writes with the session/account and workspace revision. The project model stores an immutable organization ID and can serve as the container for future OAuth applications.
- A team ownership transfer needs an eligible existing member to accept. Team ownership must be transferred before account deletion. The personal workspace can be archived, restored, or permanently removed with its projects during verified account deletion.
- The final backend run passed 13 checks, and the Chromium workflow verified the rendered Console and invitation journey. Temporary testing files were removed after verification. Lint, build and both npm audits passed.
- Production needs a replica-set MongoDB deployment, same-origin proxy and SPA fallback for Console and invitation links, validated SMTP delivery and retention procedures, and published developer terms if enabled. See the [deployment notes](SECURITY.md) and [verification results](SECURITY_AUDIT.md).

## Phase 7

- Projects now contain OAuth applications with development or production Client IDs. Web, single-page, native and machine-to-machine types use a server-derived compatibility policy. The Console supports application setup, scopes and redirects, private branding logos, credential management, lifecycle and activity.
- Confidential clients use one active, encrypted secret at a time. Credential replacement and revocation occur in the same MongoDB transaction as application updates and audits. Configuration reads follow the authoritative MongoDB state. Shared Redis quotas protect management requests and no client configuration or credentials are cached in Redis.
- `resolveClientConfiguration` prepares provider metadata in-process and checks the application, both parents and current credentials. Phase 8 uses this boundary for protocol execution.
- Configure the dedicated OAuth client secret keyring and Cloudinary credentials before using those features live. Existing local Docker Redis publishes port 6379 on all host interfaces. The verification service bound only to loopback. Restrict the deployment's port mapping or network access before exposing the host.
- The [OAuth client architecture](OAUTH_CLIENT_ARCHITECTURE.md) holds API contracts, credential and lifecycle policies and production requirements. The [security audit](SECURITY_AUDIT.md) holds the actual verification results.

## Phase 8

- oidc-provider now serves discovery, Authorization Code with mandatory S256 PKCE, UserInfo, JWKS, revocation and approved refresh rotation. Registered web, SPA and native clients use current Developer Console configuration. Identra browser accounts and consent are connected through provider interactions.
- MongoDB owns encrypted provider state. Redis owns request budgets. Signer, cookie and persistence keys come from a persistent protected file. Consent and token use recheck application status, project and workspace lifecycle, and the user account and session generation.
- Independent confidential web and public SPA examples validate ID Tokens and retrieve UserInfo. The supported runtime verified locally is Node.js 24 LTS. Local examples and configuration are in the [integration guide](docs/INTEGRATION_GUIDE.md). Machine-to-machine token issuance, resource-server introspection, pairwise subjects and assisted production signing-key operations remain follow-up work.

## Phase 9

- Central account authentication is reused by separately registered clients with their own consent and token families. The interaction screen supports explicit sign-in, switching to a freshly verified account and incremental consent. Connected Applications lists account-owned grants and lets users revoke access for an application or all third-party access. The API supports individual-grant revocation.
- RP-Initiated Logout is advertised and uses registered logout redirects. Confirmation ends the matching Identra browser session. Account-wide logout advances the account generation. Relying parties manage their own local session lifetime and front-channel and back-channel logout are disabled. [SSO](docs/SSO_ARCHITECTURE.md) · [Consent](docs/CONSENT_MANAGEMENT.md)

## Phase 10

- Account Center supports TOTP enrollment and replacement, passkey enrollment and removal, and single-use recovery codes. Password login for MFA accounts requires a restricted, expiring challenge before ordinary session issuance. Passkey sign-in uses discoverable credentials and user verification.
- Sensitive account and developer operations use recent proof. Factor changes advance the session generation and invalidate earlier OAuth grants. Email recovery resets the password while preserving MFA. The provider includes actual `acr`, `amr` and `auth_time` in ID Tokens and checks requested assurance before SSO. [MFA](docs/MFA_ARCHITECTURE.md) · [Passkeys](docs/PASSKEY_ARCHITECTURE.md) · [Assurance](docs/AUTHENTICATION_ASSURANCE.md)
- The combined Node.js 24 LTS regression passed all 13 scenarios and their parent suite with zero skips. It included both demo applications in Chromium and signup, consent, token, MFA, recovery and fail-closed datastore checks. [Security verification report](SECURITY_TEST_REPORT.md)
- Production still requires canonical HTTPS and proxy validation, stable signing and MFA keys, verified essential alert delivery, production datastore recovery drills, relying-party conformance, and a documented policy for total factor loss. [Deployment security](SECURITY.md)

## Phase 8–10 re-audit

- Added the Developer Console **Integration** tab, owner-scoped connected application details, and dedicated password, verification policy, authenticator, passkey, recovery code and recovery-email pages. The security overview reports the MFA policy from the backend and lists enrolled methods independently.
- Passkey names can be edited without reissuing the credential. New recovery code sets record an issuance date and can be intentionally copied or downloaded on their one-time screen. Setup can be canceled without deleting the existing factor.
- The [phase audit](PHASE_8_9_10_AUDIT.md) records the before-and-after comparison and completion judgment. The [requirements matrix](FEATURE_COMPLETENESS_MATRIX.md), [UI audit](UI_UX_AUDIT.md) and [test report](SECURITY_TEST_REPORT.md) record scope, navigation and observed results.
