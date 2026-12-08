# Security reporting

Report security issues to the maintainer through the repository's private vulnerability reporting channel if available. Otherwise ask the maintainer for a private reporting channel before sharing sensitive evidence. Include the affected release or commit, route or component, expected and observed behavior, and potential impact. Use synthetic accounts and redact emails, passwords, OTPs, signup tokens, SMTP credentials and database connection strings.

## Development and deployment

Use a loopback service and a dedicated replica-set database for security testing. Simulate SMTP and compromised-password screening. See the [audit findings](SECURITY_AUDIT.md) and [trust boundaries](THREAT_MODEL.md).

Before deploying publicly, validate HTTPS and trusted proxies, distributed limits, database network isolation and service-account privileges, mail delivery and abuse monitoring, secret rotation, telemetry redaction, password screening, and handling of legacy unverified accounts. Reassess login, sessions, recovery, OAuth and OpenID Connect when those features are implemented.
