# OAuth Platform

I'm building a self-hosted authentication platform that I can use across my own applications and eventually make available to other developers as well.

The idea is to have a single authentication server instead of building a separate login system for every application. Developers will be able to register their applications, manage OAuth credentials, configure redirect URLs and integrate the authentication service into their projects.

This project is currently in early development.

## Tech Stack

- Node.js and Express.js — backend and REST APIs
- MongoDB and Mongoose — database
- oidc-provider — OAuth 2.0 and OpenID Connect
- Argon2id — password hashing
- Zod — input and environment validation
- Nodemailer — SMTP delivery for verification and welcome emails
- React and Vite — planned frontend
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
    │   │   │   └── verification-rate-limit.model.js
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
    ├── postman/
    │   └── identra-signup.postman_collection.json
    ├── test/
    │   └── signup.test.js
    ├── .env.example
    └── package.json
```

## Getting Started

Make sure you have a supported Node.js LTS release (22.12 or newer), npm and MongoDB installed. You can also run MongoDB using Docker.

### 1. Install dependencies

From the project root:

```bash
cd backend
npm ci
```

Nodemailer is already in the package manifest and lockfile.

### 2. Configure environment variables

Copy `backend/.env.example` to `backend/.env` and fill in the SMTP values. Generate a dedicated 32-byte secret for `OTP_HMAC_SECRET`:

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

The verification collection uses MongoDB's unique `_id` index for one record per normalized email. Verification and IP counter collections both have a TTL index on `purgeAt`. Verification records are retained long enough to enforce the rolling hourly limits, while each OTP and token has its own expiration check. The User model retains its existing indexes, including unique email and user ID and the partial unique username index.

### 4. Start the backend

```bash
npm run dev
```

The server should be available at `http://localhost:4000`.

### 5. Check the server

Open the following URL in your browser or Postman:

```http
GET http://localhost:4000/api/v1/health
```

The endpoint should return the server status and MongoDB connection status once the backend foundation is set up.

## Email verification and registration

Import the [Postman collection](backend/postman/identra-signup.postman_collection.json) for example requests and responses. Use a test inbox and keep OTPs, passwords and signup tokens in private local variables. In Postman, get the legal versions, send a code, and copy the latest code from the inbox into `otp`. After verifying it, copy `data.signupToken` into your private environment for the register request.

| Method and path | Request | Expected result |
| --- | --- | --- |
| `GET /api/v1/auth/legal` | No body | `200` with current legal versions in `data` |
| `POST /api/v1/auth/signup/send-otp` | `email` | `202` with a generic message and empty `data` |
| `POST /api/v1/auth/signup/resend-otp` | `email` | Same `202` response, including during a cooldown or email quota |
| `POST /api/v1/auth/signup/verify-otp` | `email`, `otp` as a six-character string | `200` with `data.signupToken` and `data.expiresIn` of 900 seconds. Invalid or expired codes return `400`. |
| `POST /api/v1/auth/register` | `email`, `signupToken`, `name`, `password`, both legal versions and acknowledgements, and optional profile fields | `201` with the user profile. Invalid, expired or consumed tokens return `400`. Duplicate email or username after token proof returns a generic `409`. |

Codes expire after five minutes. Send and resend share a 60-second cooldown and a rolling maximum of five sends per email per hour. Five incorrect guesses in a rolling hour block further guesses and sends until a guess ages out. Resending replaces the active code and preserves the incorrect-guess history. Signup endpoints apply additional shared MongoDB-backed IP limits. Send and resend share 20 requests per 15-minute window, and verify allows 40. These limits return `429` and a `Retry-After` header.

Send and verify use the same flow for all email addresses. Duplicate-account checks happen after mailbox proof. An SMTP failure still counts toward the send quota, and the API response stays generic. Welcome mail is attempted after registration commits. If delivery fails, the account is ready and the backend records a generic mail failure.

OTP and token hashes are stored in MongoDB. A successful code check replaces the OTP with a 15-minute signup token bound to the email address. Registration stores the actual verification timestamp and commits account creation and token consumption in the same transaction. A failed user insert rolls back token consumption, so a valid token can still be used with corrected registration details.

### Existing unverified accounts

Existing accounts keep their verification state. Before giving legacy pending accounts access, build a separate recovery and verification flow tied to the existing account ID. Verify mailbox ownership, require fresh credentials to prevent account pre-hijacking, and invalidate any existing sessions or recovery factors before enabling access. Keep suspended and deleted accounts subject to their existing policies. Signup does not update or claim an existing account.

### Run the signup tests

Set `MONGODB_TEST_URI` to a disposable local replica set or a dedicated test cluster. The tests create and drop a randomly named database and use a simulated SMTP transport.

```powershell
cd backend
$env:MONGODB_TEST_URI = "mongodb://127.0.0.1:27017/?replicaSet=rs0&directConnection=true"
npm test
```

Before public deployment, verify delivery with your SMTP provider, configure SPF, DKIM and DMARC for the sender domain, and monitor SMTP failures and signup abuse. Configure gateway-level limits using the real client IP. Behind a reverse proxy, configure Express to trust only the proxy hops or addresses you control and verify that the proxy overwrites forwarded identity headers. The API uses the socket peer by default. Keep clocks synchronized across the API and database hosts and redact signup request and response bodies in access logs, tracing and error reporting. Welcome mail is best-effort and currently has no durable retry queue.

## Planned Features

- Centralized user registration and login
- Single Sign-On (SSO) across applications
- OAuth 2.0 and OpenID Connect support
- Developer accounts, organizations and projects
- Application registration and OAuth client credentials
- Redirect URI and scope management
- Access, refresh and ID tokens
- Session management and token revocation
- Developer dashboard and integration documentation
- Password reset and multi-factor authentication

## Development Roadmap

- [ ] Express server and MongoDB setup (in progress)
- [x] User registration with email verification
- [ ] User login
- [ ] Session management
- [ ] Password reset
- [ ] Developer accounts and organizations
- [ ] Application registration and client management
- [ ] OAuth and OIDC integration
- [ ] MongoDB persistence for OIDC data
- [ ] Developer dashboard and consent pages
- [ ] Security testing and production deployment

## Security

Since this project deals with authentication, security is an important part of the development process. The plan is to use an established OAuth/OIDC library rather than implement the protocol from scratch.

Passwords will be hashed using Argon2id. OAuth clients will use appropriate authorization flows, including Authorization Code with PKCE for user-facing applications. Redirect URIs will be strictly validated, and client secrets will only be issued to confidential clients. HTTPS, secure cookies, rate limiting and signing key management will be required for production.

The project is not production-ready yet. The features and security measures listed above are development goals, not claims of completed implementation.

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
