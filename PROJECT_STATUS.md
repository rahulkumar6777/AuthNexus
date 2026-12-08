# Identra project status

## Implemented

- Backend health, legal version and verified registration APIs. MongoDB transactions create the user and consume the signup token together.
- Email verification, resend and shared signup rate limits. SMTP delivery uses Nodemailer, and registration stores Argon2id password hashes.
- React signup pages for email, OTP, profile and confirmation. The frontend includes original Identra branding, self-hosted Geist, light and dark themes, versioned legal acceptance, and optional profile details.
- The verification screen uses one accessible input with a six-slot presentation. Registration keeps credentials and entered values in memory and clears credentials when the flow ends. A refresh starts a new signup flow.
- Vite proxies same-origin API requests in local development. Production hosting must forward the API prefix and serve the client-side route fallback.
- See the [security audit](SECURITY_AUDIT.md) for reviewed backend controls and deployment risks.

## Frontend verification

- Lint and production build passed. The frontend npm audit reported zero known vulnerabilities.
- The production build completed signup end to end in Chromium using the actual backend, an isolated MongoDB replica set, and simulated SMTP. Checks covered OTP paste and keyboard editing, resend and expiry, wrong codes, token expiry and replay rejection, profile validation, duplicate submission prevention, navigation, refresh, network interruption, rate limits, and browser storage.
- Signup screenshots cover 1920, 1440, 1024, 768, 390 and 320 pixels. Automated axe checks found no violations on the checked screens. Native mobile autofill, screen reader behavior and live inbox delivery remain unverified.
- See [desktop](frontend/screenshots/signup-1440.png), [mobile](frontend/screenshots/signup-390.png), [dark theme](frontend/screenshots/signup-dark.png), and the [verification step](frontend/screenshots/verification.png).

## Before public registration

- Publish the actual Terms of service and Privacy notice, then configure their public HTTPS URLs and matching backend policy versions.
- Validate the production proxy and routing configuration, distributed quotas, database access controls, SMTP deliverability, abuse monitoring and telemetry redaction.
- Establish compromised-password screening and plan legacy unverified account recovery. Keep email verification scoped to proving mailbox control.

## Remaining roadmap

Login, sessions, account management, MFA and passkeys, developer console, application registration, OAuth and OpenID Connect remain future phases.
