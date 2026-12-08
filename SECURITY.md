# Security reporting

Report security issues to the maintainer through the repository's private vulnerability reporting channel if available. Otherwise ask the maintainer for a private reporting channel before sharing sensitive evidence. Include the affected release or commit, route or component, expected and observed behavior, and potential impact. Use synthetic accounts and redact emails, passwords, OTPs, signup tokens, SMTP credentials and database connection strings.

## Development and deployment

Use a loopback service and a dedicated replica-set database for security testing. Simulate SMTP and compromised-password screening. See the [audit findings](SECURITY_AUDIT.md) and [trust boundaries](THREAT_MODEL.md).

Before deploying publicly, validate HTTPS and trusted proxies, distributed limits, database network isolation and service-account privileges, mail delivery and abuse monitoring, secret rotation, telemetry redaction, password screening, and handling of legacy unverified accounts. Reassess trust boundaries when adding OAuth and OpenID Connect.

## Developer Console

Check workspace membership and permissions server-side using the signed-in account. Workspace writes revalidate the account/session in a MongoDB transaction, serialize through the workspace revision, then check the current role. Cross-tenant resource queries include the authorized workspace ID. User-level platform roles confer no organization privileges. Membership removal applies to subsequent requests. A read already in flight can finish with its previously authorized snapshot.

Protect invitation email URLs, request bodies, CSRF tokens and session cookies from logs, tracing and replay tooling. Invitation credentials are random, stored as digests, expire explicitly and are consumed in the same transaction as membership creation. Email delivery starts after commit. Maintain provider-side mail quotas and rate alerts in addition to the application's actor, workspace and recipient limits. Verify that mail link rewriting and scanners preserve URL fragments. Opening a link performs no membership change.

Workspace activity is accessible to owner, admin and developer roles and contains allowlisted event data. The application exposes no edit or delete API for individual audit entries. MongoDB administrators and backups remain within the privileged trust boundary. Configure backup retention and account-deletion restoration procedures alongside the activity TTL. Validate MongoDB replica-set failover, concurrent operations across application replicas and gateway no-store behavior before public deployment.
