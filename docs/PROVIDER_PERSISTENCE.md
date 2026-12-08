# Provider persistence

The MongoDB adapter owns provider Sessions, Interactions, Grants, AuthorizationCodes, opaque AccessTokens, RefreshTokens and replay records. Redis supplies shared admission quotas only. The adapter's Client lookup reads the existing application collections directly for each lookup. It does not persist decrypted credentials, or use a Redis client cache.

MongoDB rows use HMAC-derived lookup IDs and indexes for provider session UID and grant membership. Encrypted AES-256-GCM payloads bind to those lookup IDs as associated data. Active queries enforce expiration explicitly, independently of MongoDB TTL cleanup. Account subjects and selected lifecycle metadata are available for cleanup and authorization decisions. Application and project records remain the authoritative status source.

A conditional update consumes an authorization code or refresh token and throws a protocol error if consumption fails. Refresh replay marks the grant revoked. Access and refresh lookups and saves revalidate grant, user, application and parent state. These checks keep concurrent late writes unusable after a committed revocation. If a dependency failure occurs after consume, a code or refresh token may be spent even when the client receives no result. The relying party must restart authorization. MongoDB and Redis do not share a transaction.

If Redis is unavailable, provider admission fails closed. If MongoDB is unavailable, client lookup and persistent protocol operations fail closed. Database backups must pair with the matching state key and respect deleted-account and revoked-grant handling. Monitor replica-set availability, disk and TTL lag and avoid credential material in database query tracing and protocol monitoring.
