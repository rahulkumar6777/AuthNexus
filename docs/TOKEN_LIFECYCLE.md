# Token lifecycle

| Object | Default lifetime |
| --- | --- |
| Authorization code | 60 seconds, one successful consume |
| Opaque access token | 10 minutes |
| RS256 ID token | 5 minutes |
| Browser interaction | 15 minutes |
| Refresh token | 7 days inactivity, up to 30 days from initial issuance |
| Consent grant | 30 days from grant creation |

The backend environment supports changing these lifetimes. Provider refresh rotation uses the original token-family issuance time and caps each rotated token by both the remaining absolute lifetime and the configured inactivity window. Refresh requires a client registered for refresh, an explicitly consented offline access request, and a valid grant. Include `prompt=consent` when requesting `offline_access`. Concurrent refresh reuse can revoke the entire family, including a newly-issued replacement. Relying parties must serialize refresh and restart authorization if a refresh cannot be recovered.

UserInfo, token exchange and refresh recheck user and client eligibility. Existing session-version changes from password reset, password change, email change and account-wide sign-out invalidate earlier OAuth grants. Individual browser sign-out ends central and provider browser reuse while previously authorized third-party grants remain subject to their expiration and revocation policy. Account deletion removes the owned protocol records. During a suspension, account eligibility denies OAuth use. An out-of-band suspension or reactivation process must also increment the account's session version if prior grants must remain permanently invalid.

Application configuration versions bind grants to the current client, including credential rotation, disable and archive. Parent archival advances an OIDC epoch, so a restore cannot revive earlier grants. The RFC 7009 endpoint verifies the requesting client owns the token and invalidates its grant. RS256 ID tokens already delivered to third parties can remain cryptographically verifiable until their expiration. They cannot authorize UserInfo or Identra management API calls. [Token revocation](https://www.rfc-editor.org/rfc/rfc7009.html)
