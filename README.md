# OAuth Platform

I'm building a self-hosted authentication platform that I can use across my own applications and eventually make available to other developers as well.

The idea is to have a single authentication server instead of building a separate login system for every application. Developers will be able to register their applications, manage OAuth credentials, configure redirect URLs and integrate the authentication service into their projects.

This project is currently in early development.

## Tech Stack

- Node.js and Express.js — backend and REST APIs
- MongoDB and Mongoose — database
- Redis — shared request quotas with automatic expiry
- Cloudinary — private profile picture storage
- oidc-provider — OAuth 2.0 and OpenID Connect
- Argon2id — password hashing
- Zod — input and environment validation
- Nodemailer — SMTP delivery for verification and welcome emails
- React, Vite and Tailwind CSS — signup frontend
- Docker — local development and deployment

## Project Structure

```text
oauth-platform/
└── backend/
    ├── src/
    │   ├── config/
    │   │   └── mail.js
    │   ├── lib/
    │   │   └── env.js
    │   ├── modules/
    │   │   ├── auth/
    │   │   ├── mail/
    │   │   │   ├── mail.check.js
    │   │   │   ├── mail.service.js
    │   │   │   └── templates/
    │   │   │       ├── verification.template.js
    │   │   │       └── welcome.template.js
    │   │   ├── verification/
    │   │   │   ├── verification.controller.js
    │   │   │   ├── verification.model.js
    │   │   │   ├── verification.routes.js
    │   │   │   ├── verification.service.js
    │   │   │   ├── verification.validator.js
    │   │   ├── users/
    │   │   ├── developers/
    │   │   ├── organizations/
    │   │   ├── applications/
    │   │   └── oauth/
    │   ├── middleware/
    │   ├── adapters/
    │   ├── routes/
    │   ├── utils/
    │   │   ├── otp.js
    │   │   └── token.js
    │   ├── app.js
    │   └── server.js
    └── package.json
```

## Getting Started

Use Node.js 24 LTS and npm for the verified OAuth, OIDC and MFA setup. MongoDB and Redis can run locally or through Docker. MongoDB must support replica-set transactions.

### 1. Install dependencies

From the project root:

```bash
cd backend
npm ci
```

Nodemailer is already in the package manifest and lockfile.

### 2. Configure environment variables

Copy `backend/.env.example` to `backend/.env` and fill in the OTP secret and SMTP settings. The local defaults are shown below.

```dotenv
NODE_ENV=development
PORT=4000
HOST=127.0.0.1
MONGODB_URI=mongodb://127.0.0.1:27017/oauth_platform?replicaSet=rs0&directConnection=true
REDIS_URL=redis://127.0.0.1:6379
REDIS_KEY_PREFIX=identra
CLOUDINARY_CLOUD_NAME=
CLOUDINARY_API_KEY=
CLOUDINARY_API_SECRET=
ISSUER_URL=http://localhost:4000
FRONTEND_URL=http://localhost:5173
OTP_HMAC_SECRET=
SMTP_HOST=smtp.example.com
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=
SMTP_PASS=
SMTP_FROM=accounts@example.com
```

Generate a dedicated 32-byte secret for `OTP_HMAC_SECRET`:

```bash
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

Keep the secret out of source control and use the same value across replicas of the backend. Rotating it invalidates outstanding OTPs. If you're using MongoDB Atlas, replace `MONGODB_URI` with your own connection string. Never commit your `.env` file or real credentials.

Set `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` and `SMTP_FROM` using your provider's SMTP settings. Use `SMTP_SECURE=true` for implicit TLS (typically port 465), or `false` for required STARTTLS (typically port 587). Use your provider's verified sender as `SMTP_FROM`. Gmail, Mailtrap, Brevo, Resend and Amazon SES use the same configuration fields with their own host, credentials and sender requirements.

Run `npm run mail:check` from `backend` to verify connection, TLS and authentication. Test an actual signup with a mailbox you control to verify sender acceptance and delivery.

### 3. Start MongoDB

Registration needs MongoDB transactions. For local development, start a single-member replica set:

```bash
docker run -d --name identra-mongodb -p 127.0.0.1:27017:27017 -v identra_mongo_data:/data/db mongo:8.0 --replSet rs0 --bind_ip_all
docker exec identra-mongodb mongosh --eval 'rs.initiate({_id:"rs0",members:[{_id:0,host:"localhost:27017"}]})'
```

Run the second command once MongoDB is listening, then wait for `rs.status()` to show a primary. The example URI is intended for a backend running on the host. If you already have a database, back it up and plan how to migrate its data before switching. For production, use an authenticated, TLS-enabled replica set or a supported sharded cluster with reachable member hostnames. Startup checks the topology and builds the required indexes before accepting requests. Registration fails closed when transactions are unavailable.

The verification collection uses MongoDB's unique `_id` index for one record per normalized email and a TTL index on `purgeAt`. Verification records are retained long enough to enforce hourly per-email limits, while each OTP and token has its own expiration check. The User model defines unique email and user ID indexes. Older databases may still contain the retired signup IP counter collection. Its remaining records expire through their existing TTL index.

### 4. Connect Redis

The backend uses Redis at `redis://127.0.0.1:6379` by default. If you already run Redis there, reuse it. Otherwise you can start a local instance.

```bash
docker run -d --name identra-redis -p 127.0.0.1:6379:6379 -v identra_redis_data:/data redis:8-alpine redis-server --appendonly yes --maxmemory-policy noeviction
```

Set `REDIS_URL` to your Redis endpoint. Use a private, authenticated service with TLS (`rediss://`) for remote deployments. API replicas in the same environment must use the same endpoint, `REDIS_KEY_PREFIX` and `AUTH_HMAC_SECRET`. Use an environment-specific prefix. Keep eviction disabled for quota keys and size memory to the number of active clients and counters. A restart without restored Redis data or changing the prefix resets active quota windows. At initial cutover, switch API replicas together so old and new versions do not count requests separately.

Redis keeps separate API quotas by request group. The limits are shared across backend instances and are counted per client IP. GET and HEAD use the same read quotas.

| Request group | API limit |
| --- | --- |
| Session reads and account reads | 180 per minute each |
| Developer Console reads | 360 per minute |
| Legal metadata and media reads | 120 per minute each |
| Login, signup, recovery, other auth writes, account writes and developer writes | 100 per 10 minutes each |
| Unclassified API requests | 100 per 10 minutes |

Endpoint-specific limits still apply for registration, OTPs, recovery, account mutations and workspace invitations. Health checks report readiness outside the rate limits. Quotas use expiring keyed digests and regular API requests return `503` if Redis is unavailable. MongoDB remains authoritative for sessions, login cooldowns, verification and recovery proofs, membership and audit records. The request groups reuse the Redis-backed Express store. [Express rate-limit stores](https://github.com/express-rate-limit/express-rate-limit/blob/main/docs/reference/stores.mdx)

### 5. Start the backend

```bash
npm run dev
```

The server should be available at `http://localhost:4000`.

### 6. Check the server

Open the following URL in your browser or Postman:

```http
GET http://localhost:4000/api/v1/health
```

The endpoint reports MongoDB and Redis connection status and returns `503` while either dependency is disconnected.

## Email verification and registration

Start the backend, then run `npm ci` and `npm run dev` from `frontend/` in a separate terminal. Open the URL printed by Vite to use the signup UI. See the [frontend setup](frontend/README.md) and [project status](PROJECT_STATUS.md).

## Sign-in and sessions

Visit `/login` after registering. `/account` shows the signed-in profile and active sessions. Standard sessions idle out after 30 minutes with a 12-hour maximum. Remember Me uses a persistent cookie with a seven-day idle limit and a 30-day maximum. Passive account refreshes do not count as activity.

| Method | Route under `/api/v1/auth` |
| --- | --- |
| POST | `/login` |
| GET | `/me`, `/sessions` |
| POST | `/logout`, `/logout-all`, `/logout-others` |
| DELETE | `/sessions/:sessionId` |

Login accepts `email`, `password` and optional `rememberMe`. Browser login sends JSON and `X-Identra-Request: 1` from the configured `FRONTEND_URL` origin. The authenticated response and `GET /me` supply a session-bound CSRF token. Send it as `X-CSRF-Token` for authenticated mutations. Cookie credentials stay on the same origin.

Use [the backend environment example](backend/.env.example) to configure session lifetimes and the maximum active session count. Generate `AUTH_HMAC_SECRET` independently from the OTP key using the same random-byte command above. Share the auth key among API replicas. On rotation, clients can fetch fresh CSRF tokens from `/me` and abuse-counter keyspaces restart.

### Production ingress

Use one canonical HTTPS origin for the frontend and API. Set `FRONTEND_URL` to that exact origin and `TRUSTED_PROXY_CIDRS` to the immediate ingress addresses or subnets. Restrict direct network access to the backend. The ingress must overwrite `Host` and `X-Forwarded-Host` with the public host, `X-Forwarded-Proto` with `https`, and `X-Forwarded-For` with the verified client IP. Forward a single IP value. The API rejects mismatched authorities and traffic outside that trust boundary. `ISSUER_URL` remains the deployment's issuer setting.

Terminate TLS at the ingress, publish HSTS on both the frontend and API, preserve `Cache-Control: no-store` headers, and bypass proxy caches for `/api/v1/auth` and `/api/v1/account`. Serve the client route fallback for `/login`, `/forgot-password` and `/account/*`. A starting frontend CSP is `default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' blob:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'`. Validate it on the deployed frontend.

See the [security audit](SECURITY_AUDIT.md) for local verification results and remaining deployment checks.

## Account Center and recovery

Use `/forgot-password` to reset a password with the verified inbox. A reset or signed-in password change signs out every existing device, including the one initiating the change. If the verified inbox is unavailable, recovery and email change cannot proceed. Identra sends a separate code to each inbox for email change, then requires fresh login.

The [Account Center](frontend/README.md) is at `/account`. It includes profile and username editing, pictures, sign-in and security, devices, security activity, privacy, preferences and account deletion. Username and additional names are optional account settings. They are absent from signup.

The User model adds a partial unique index for populated usernames. Its definition matches the earlier username index. For an existing database with manually changed indexes or legacy values, inspect the index and check for duplicates before rolling out. The implementation did not run a data migration.

- Recovery endpoints under `/api/v1/auth/password` are `POST /forgot`, `/resend-otp`, `/verify-otp`, `/reset`, and `/change`. `POST /api/v1/auth/reauthenticate` rotates the existing session credential after password confirmation.
- Under `/api/v1/account`, profile and preferences use GET and PATCH. Avatar uses POST and DELETE at `/avatar` and authenticated GET at `/avatar/:revision`. Security activity uses GET at `/security/activity` with an optional `after` cursor. Privacy metadata uses GET at `/privacy`.
- Sensitive operations use POST at `/email/change/{request,verify-current,verify-new,confirm}`, `/data-export`, and `/delete/{request,verify,confirm}`. The final deletion request requires an email proof and the exact confirmation word `DELETE`.
- Recovery and account verification are stored separately from signup in `accountchallenges`. OTPs and proof tokens are stored as digests. Defaults are five-minute codes, a 60-second send cooldown, five verification attempts per window, a 15-minute proof lifetime, and five minutes for recent authentication. Configuration is in [the backend environment example](backend/.env.example).

Reset and change screen new passwords through [Pwned Passwords range queries](https://haveibeenpwned.com/API/v3#PwnedPasswords). The backend sends only the first five hex characters of the SHA-1 digest and compares the rest locally. Screening times out after four seconds and fails closed with a retry response. Existing login and signup contracts are preserved.

Avatar uploads accept JPEG, PNG and WebP signatures within a 2 MiB input limit. The server rejects animation and images larger than 4096 pixels per side, strips metadata via re-encoding, and stores one 256 × 256 WebP per account in MongoDB. Retrieval is authorized and uncached. For public deployment, allow `blob:` alongside `'self'` in the frontend `img-src` CSP for client previews. A future object-store adapter should preserve access control, atomic ownership changes, and deletion of replaced objects.

JSON export includes the approved profile fields, preferences, acceptance records, and coarse active-session details. It excludes credential and challenge digests, security event internals, abuse counters, other accounts, and avatar bytes. Account deletion immediately removes the live account, picture reference, sessions and account-linked challenge and activity records in a transaction. Cloudinary deletion runs through the retryable cleanup queue. The permanent user ID is never reused. Email and username values become available after deletion. Anonymous deletion audit receipts and quota records follow their TTLs. Deployments must define backup expiry and restoration procedures so restored backups do not silently resurrect deleted accounts.

### Cloudinary profile pictures

Set `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY` and `CLOUDINARY_API_SECRET` in the backend's `.env`. With all three blank, legacy MongoDB pictures stay readable and new uploads return `503`. Identra validates the upload, removes metadata by converting it to a 256 × 256 WebP, and uploads it as an authenticated Cloudinary image. Browsers use the existing account avatar route. That route verifies ownership and relays the image without exposing provider identifiers, credentials or signed download URLs.

To move existing pictures after configuring Cloudinary, run `npm run avatars:migrate` from `backend`. Each migrated profile picture retains its existing Identra URL. A migration interrupted after some pictures have moved can be run again. Keep the backend running to process the MongoDB cleanup queue for replaced, deleted or abandoned uploads. If Cloudinary is temporarily unavailable, uploads and cloud image reads return a retryable response. Cleanup resumes after recovery. [Cloudinary Node.js SDK](https://cloudinary.com/documentation/node_integration) · [Authenticated Cloudinary assets](https://cloudinary.com/documentation/image_upload_api_reference)

See the [security audit](SECURITY_AUDIT.md) for verification results and deployment risks.

Get the legal versions, send a code, and submit the latest code from the inbox as `otp`. Use the returned `data.signupToken` for the register request. Keep OTPs, passwords and signup tokens private.

| Method and path | Request | Expected result |
| --- | --- | --- |
| `GET /api/v1/auth/legal` | No body | `200` with current legal versions in `data` |
| `POST /api/v1/auth/signup/send-otp` | `email` | `202` with a generic message and empty `data` |
| `POST /api/v1/auth/signup/resend-otp` | `email` | Same `202` response, including during a cooldown or email quota |
| `POST /api/v1/auth/signup/verify-otp` | `email`, `otp` as a six-character string | `200` with `data.signupToken` and `data.expiresIn` of 900 seconds. Invalid or expired codes return `400`. |
| `POST /api/v1/auth/register` | `email`, `signupToken`, `name`, `password`, both legal versions and acknowledgements, and optional profile fields | `201` with the user profile. Invalid, expired or consumed tokens return `400`. A duplicate email after token proof returns a generic `409`. |

Codes expire after five minutes. Send and resend share a 60-second cooldown and a rolling maximum of five sends per email per hour. Five incorrect guesses in a rolling hour block further guesses and sends until a guess ages out. Resending replaces the active code and preserves the incorrect-guess history. Signup endpoints apply additional shared Redis IP limits. Send and resend share 20 requests per 15-minute window, and verify allows 40. These limits return `429` and a `Retry-After` header.

Send and verify use the same flow for all email addresses. Duplicate-account checks happen after mailbox proof. An SMTP failure still counts toward the send quota, and the API response stays generic. Welcome mail is attempted after registration commits. If delivery fails, the account is ready and the backend records a generic mail failure.

OTP and token hashes are stored in MongoDB. A successful code check replaces the OTP with a 15-minute signup token bound to the email address. Registration stores the actual verification timestamp and commits account creation and token consumption in the same transaction. A failed user insert rolls back token consumption, so a valid token can still be used with corrected registration details.

### Existing unverified accounts

Existing accounts keep their verification state. Before giving legacy pending accounts access, build a separate recovery and verification flow tied to the existing account ID. Verify mailbox ownership, require fresh credentials to prevent account pre-hijacking, and invalidate any existing sessions or recovery factors before enabling access. Keep suspended and deleted accounts subject to their existing policies. Signup does not update or claim an existing account.

Before public deployment, verify delivery with your SMTP provider, configure SPF, DKIM and DMARC for the sender domain, and monitor SMTP failures and signup abuse. Configure gateway-level limits using the real client IP. Behind a reverse proxy, configure Express to trust only the proxy hops or addresses you control and verify that the proxy overwrites forwarded identity headers. The API uses the socket peer by default. Keep clocks synchronized across the API and database hosts and redact signup request and response bodies in access logs, tracing and error reporting. Welcome mail is best-effort and currently has no durable retry queue.

## Developer Console

Open `/console` from the Account Center. Sign in with your existing Identra account, then create a personal workspace or a team organization. Accounts and sessions are shared with the Account Center, while privileges come from each workspace membership. One person can hold different roles in different workspaces.

| Permission | Owner | Admin | Developer | Viewer |
| --- | :---: | :---: | :---: | :---: |
| View workspace, projects and members | Yes | Yes | Yes | Yes |
| Edit or create projects | Yes | Yes | Yes | — |
| View organization activity | Yes | Yes | Yes | — |
| Archive or restore projects | Yes | Yes | — | — |
| Edit workspace name and description | Yes | Yes | — | — |
| Change a team workspace slug | Yes | — | — | — |
| Invite, remove or change developers and viewers | Yes | Yes | — | — |
| Invite, remove or change admins | Yes | — | — | — |
| Archive, restore or initiate ownership transfer | Yes | — | — | — |

Members can leave a team after reconfirming their password as required. The owner must transfer ownership before leaving. A team owner selects an eligible existing member to receive a transfer. The recipient explicitly accepts within 24 hours with recent authentication, and the former owner becomes an admin. A personal workspace remains with its original owner. Archival keeps membership and resources readable and stops ordinary workspace changes. Invitations and pending transfers are canceled on archive. An archived team can still be transferred or restored.

Invitations expire after seven days by default. Accept with a signed-in, active account that owns the invited verified email address. Opening the link displays a prompt, and acceptance creates the membership. Resending replaces the previous link. A refresh during signup, login or acceptance may require reopening the latest link from email. Delivery is attempted after the invitation commits. If SMTP fails, the sender can retry using Resend after the cooldown.

An account can belong to up to 50 workspaces. Each workspace supports up to 100 members, 100 projects and 30 active invitations. A project belongs to one workspace for its lifetime, and project slugs are unique within that workspace. Archive and restore preserve the project identifier. Account deletion requires transferring every owned team, including archived teams, and archiving the owned personal workspace first. Deletion removes the archived personal workspace and its projects and removes the account's team memberships. Shared team projects remain.

| API base under `/api/v1` | Methods and paths |
| --- | --- |
| `/developer` | `GET /me`, `POST /terms`, `POST /onboarding` |
| `/organizations` | `GET /`, `POST /` |
| `/organizations/:organizationId` | `GET /`, `PATCH /`, `POST /archive`, `POST /restore`, `POST /leave`, `GET /activity` |
| Workspace membership | `GET /members`, `PATCH /members/:memberId`, `DELETE /members/:memberId` |
| Workspace ownership | `POST /ownership/transfer`, `POST /ownership/accept`, `DELETE /ownership/transfer` |
| Workspace invitations | `GET /invitations`, `POST /invitations`, `POST /invitations/:invitationId/resend`, `DELETE /invitations/:invitationId` |
| Workspace projects | `GET /projects`, `POST /projects`, `GET /projects/:projectId`, `PATCH /projects/:projectId`, `POST /projects/:projectId/archive`, `POST /projects/:projectId/restore` |
| `/invitations` | `POST /preview`, `POST /accept` with the email link credential in the JSON body |

The APIs return the existing `{ success, message, data }` envelope. IDs are server-issued UUIDs. Member, project and activity lists return `items` and `nextCursor` with up to 25 items per page. Use `after` for the next page, `q` to search members or projects, `type` to filter activity by resource and `projectId` for one project's activity. State changes require the session's CSRF token and the configured same origin. Destructive and privileged changes also require recent authentication and, where specified, explicit confirmation. Inaccessible tenant resources return a generic `404`.

Use a MongoDB replica set. Startup initializes the collections and their indexes. These include unique public IDs, a unique personal workspace per account, globally unique workspace slugs, tenant-scoped membership and project-slug keys, a partial unique owner membership per workspace, and TTL indexes for invitations, transfers and activity. Tenant activity contains allowlisted identifiers, event types, timestamps and applicable roles. Retention is 90 days by default. Database operators are privileged and can modify records. See [security controls and limits](SECURITY.md).

Set `DEVELOPER_TERMS_VERSION` and `DEVELOPER_TERMS_URL` together to require versioned developer acceptance for onboarding and ordinary workspace changes. The URL must be HTTPS. Blank values disable the extra legal gate. Use `DEVELOPER_INVITE_HOURS` (1–336) and `DEVELOPER_AUDIT_DAYS` (30–365) to change retention defaults. Production hosting must serve the SPA for `/console/*` and `/invitation`, forward `/api/v1/*` to Identra and preserve the API's no-store policy. Projects are the tenant containers for OAuth applications.

## OAuth application management

Open an existing project in the Developer Console and select **Applications**. Register web, single-page, native and machine-to-machine clients with separate development and production Client IDs. Owners and admins manage lifecycle and confidential credentials. Developers can register clients and update configuration and branding.

Set `OAUTH_CLIENT_SECRET_KEY_ID` and `OAUTH_CLIENT_SECRET_KEYS` in the backend to enable confidential client secret generation. Generate a dedicated 32-byte hex key and map it to the active key ID in the JSON keyring. Store it with the backend's other secrets. Set the Cloudinary credentials already used by profile pictures to enable application logos. See the [client architecture and API contract](OAUTH_CLIENT_ARCHITECTURE.md).

## Sign in with Identra

Enable the provider by running `npm run oidc:keys` inside `backend` and setting `OIDC_KEYS_FILE=.oidc-keys.json`. Set `OIDC_ISSUER_URL` to the same canonical origin as `FRONTEND_URL`. The developer proxy forwards protocol endpoints to the backend. Discovery is available at `/.well-known/openid-configuration`.

Register a web, SPA or native client in the Developer Console and use Authorization Code with PKCE S256. The provider uses Identra login and consent, issues RS256 ID tokens, relays authorized UserInfo and supports token revocation and eligible refresh rotation. See the [integration guide](docs/INTEGRATION_GUIDE.md), [provider architecture](docs/OIDC_ARCHITECTURE.md), [token lifecycle](docs/TOKEN_LIFECYCLE.md), [signing keys](docs/SIGNING_KEY_MANAGEMENT.md) and [persistence](docs/PROVIDER_PERSISTENCE.md).

Identra reuses the central browser authentication across applications and asks for the appropriate consent per client. Applications can use discovery for RP-Initiated Logout. Users can review and revoke grants in **Account Center → Connected applications**. [SSO](docs/SSO_ARCHITECTURE.md) · [Consent and revocation](docs/CONSENT_MANAGEMENT.md)

Enable TOTP, passkeys and recovery codes by setting `MFA_ENCRYPTION_KEY` to a dedicated random 32-byte hex value in `backend/.env`. Keep the value stable across restarts and replicas. `WEBAUTHN_RP_ID` defaults to the exact hostname of `FRONTEND_URL`. Use `localhost` for local browser development and HTTPS in production. Manage methods from **Account Center → Sign-in and security**. [MFA](docs/MFA_ARCHITECTURE.md) · [Passkeys](docs/PASSKEY_ARCHITECTURE.md) · [Recovery](docs/ACCOUNT_RECOVERY_POLICY.md)

Open **Developer Console → Workspace → Projects → Project → Applications → Application → Integration** to copy live issuer endpoints and find the registered callback, scopes and PKCE guidance. The security overview links directly to password, two-step verification, authenticator, passkeys, recovery email and recovery code management. Choose an application in **Connected applications** to inspect its permissions and remove access. [Re-audit](PHASE_8_9_10_AUDIT.md) · [UI navigation and review](UI_UX_AUDIT.md)

## Development Roadmap

- [x] Express server and MongoDB setup
- [x] User registration with email verification
- [x] User login
- [x] Browser session management
- [x] Password reset and Account Center
- [x] Developer Console, organizations and projects
- [x] Application registration and client management
- [x] OAuth Authorization Code and OIDC integration
- [x] MongoDB persistence for OIDC data
- [x] Central SSO, consent and Connected Applications
- [x] MFA, passkeys, recovery codes and step-up authentication
- [ ] Production deployment and relying-party conformance review

## Security

Identra uses Argon2id password hashes and oidc-provider for Authorization Code with PKCE. The provider validates registered redirect URIs and uses secret-based authentication for confidential web clients. Public deployment depends on validating HTTPS ingress, provider and MFA keys, datastore recovery, mail delivery and relying-party behavior. [Security and deployment requirements](SECURITY.md) · [Verification results](SECURITY_TEST_REPORT.md)

## References

- [OAuth 2.0](https://oauth.net/2/)
- [OpenID Connect](https://openid.net/developers/how-connect-works/)
- [oidc-provider](https://github.com/panva/node-oidc-provider)
- [OAuth 2.0 Security Best Practices](https://www.rfc-editor.org/rfc/rfc9700.html)
- [MongoDB transactions](https://www.mongodb.com/docs/manual/core/transactions/)
- [MongoDB TTL indexes](https://www.mongodb.com/docs/manual/core/index-ttl/)
- [Mongoose transactions](https://mongoosejs.com/docs/transactions.html)
- [Nodemailer SMTP transport](https://nodemailer.com/smtp/)
- [OWASP token and code handling guidance](https://cheatsheetseries.owasp.org/cheatsheets/Forgot_Password_Cheat_Sheet.html)

## Author

Rahul Kumar
