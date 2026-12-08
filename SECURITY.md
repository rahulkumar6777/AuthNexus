# Security reporting

Report security issues to the maintainer through the repository's private vulnerability reporting channel if available. Otherwise ask the maintainer for a private reporting channel before sharing sensitive evidence. Include the affected release or commit, route or component, expected and observed behavior, and potential impact. Use synthetic accounts and redact emails, passwords, OTPs, signup tokens, SMTP credentials and database connection strings.

## Development and deployment

Use a loopback service and a dedicated replica-set database for security testing. Simulate SMTP and compromised-password screening. See the [audit findings](SECURITY_AUDIT.md) and [trust boundaries](THREAT_MODEL.md).

Before deploying publicly, validate HTTPS and trusted proxies, distributed limits, database network isolation and service-account privileges, mail delivery and abuse monitoring, secret rotation, telemetry redaction, password screening, and handling of legacy unverified accounts. Reassess trust boundaries when adding OAuth and OpenID Connect.

## Developer Console

Check workspace membership and permissions server-side using the signed-in account. Workspace writes revalidate the account/session in a MongoDB transaction, serialize through the workspace revision, then check the current role. Cross-tenant resource queries include the authorized workspace ID. User-level platform roles confer no organization privileges. Membership removal applies to subsequent requests. A read already in flight can finish with its previously authorized snapshot.

Protect invitation email URLs, request bodies, CSRF tokens and session cookies from logs, tracing and replay tooling. Invitation credentials are random, stored as digests, expire explicitly and are consumed in the same transaction as membership creation. Email delivery starts after commit. Maintain provider-side mail quotas and rate alerts in addition to the application's actor, workspace and recipient limits. Verify that mail link rewriting and scanners preserve URL fragments. Opening a link performs no membership change.

Workspace activity is accessible to owner, admin and developer roles and contains allowlisted event data. The application exposes no edit or delete API for individual audit entries. MongoDB administrators and backups remain within the privileged trust boundary. Configure backup retention and account-deletion restoration procedures alongside the activity TTL. Validate MongoDB replica-set failover, concurrent operations across application replicas and gateway no-store behavior before public deployment.

## Redis and Cloudinary

Redis is part of the API admission path. Use private network access, authenticate clients, enable TLS for remote connections and preserve active TTLs across restarts where possible. Keep quota eviction disabled. Monitor Redis memory, availability and rejection rates. MongoDB continues to govern session revocation, progressive login throttling and single-use credential consumption. [Redis production client guidance](https://redis.io/docs/latest/develop/clients/nodejs/produsage/)

Keep Cloudinary credentials on the backend. The owner-only avatar route obtains a short-lived signed download internally and returns no-store image bytes. MongoDB stores cloud references and durable deletion jobs. A successful account or avatar deletion removes the active reference immediately. Provider deletion is retried and can lag during a provider outage. Monitor cleanup failures and pending jobs, and confirm provider backup retention and access policy before using real profile pictures. [Cloudinary upload and download API](https://cloudinary.com/documentation/image_upload_api_reference)

## OAuth application management

Use a dedicated encryption keyring for OAuth client secrets. Keep keys separate from MongoDB backups and rotate client credentials before removing an older key. Exclude issuance and rotation request and response bodies, credentials, signed media URLs and cookies from proxy and application telemetry. Treat the future internal configuration resolver's output as credential material.

Validate current tenant membership and application ownership for management operations. OAuth clients become ineligible on app disable/archive, parent archive or missing/expired confidential credentials. Review native callback ownership and application abuse controls before public distribution. [Client architecture](OAUTH_CLIENT_ARCHITECTURE.md)

## OpenID Connect provider

Route protocol endpoints only through the configured canonical HTTPS origin. Protect provider key files, central session cookies, OAuth codes, tokens and credentials from access logs, tracing and browser storage. A provider process consumes codes and refresh tokens with conditional MongoDB writes. Client secret rotation, client configuration changes and parent archival invalidate earlier token families at the authoritative read boundary.

Public deployment still requires validated TLS ingress, stable and protected key distribution, Redis network isolation and persistence, MongoDB recovery procedures, and a relying-party conformance review. Route protocol errors without management API wrappers. Keep authorization for non-Identra resource servers disabled until an explicit resource and audience policy exists. [Provider security architecture](docs/OIDC_ARCHITECTURE.md) · [Key management](docs/SIGNING_KEY_MANAGEMENT.md) · [Provider persistence](docs/PROVIDER_PERSISTENCE.md)

## MFA and passkeys

Keep `MFA_ENCRYPTION_KEY` stable and protected across backend replicas. Validate trusted HTTPS ingress, WebAuthn RP ID and origin continuity, time synchronization for TOTP and secret backup recovery before public use. Restrict the production frontend's image policy to the required assets including local `blob:` QR images. Exclude passwords, OTPs, WebAuthn ceremony payloads, TOTP enrollment data, recovery codes and account cookies from traces and request capture. Test essential alert delivery and establish a recovery policy for users who lose every enrolled factor. [MFA architecture](docs/MFA_ARCHITECTURE.md) · [Recovery policy](docs/ACCOUNT_RECOVERY_POLICY.md) · [Assurance policy](docs/AUTHENTICATION_ASSURANCE.md)
