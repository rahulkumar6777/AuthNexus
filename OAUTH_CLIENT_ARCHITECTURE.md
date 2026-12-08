# OAuth application management

See the [Phase 8 provider architecture](docs/OIDC_ARCHITECTURE.md) for current protocol execution and token eligibility. This document records the application-management and client credential design introduced in Phase 7.

Phase 7 registers clients inside projects and prepares metadata for the OAuth engine. Open the Developer Console, select a workspace and project, and open **Applications**. The existing Identra session, organization role, CSRF controls and recent-authentication checks protect management operations.

## Application and client metadata

One record in `oauth_applications` holds the application and its client configuration. The server derives classification, grant types, response types, authentication method and PKCE from the immutable client type and editable refresh-token policy. Project, organization, application and client identifiers are immutable. Public Client IDs have a development or production prefix and 192 random bits. Two environments use separate application records, Client IDs, callbacks and secrets. A unique Client ID reservation in `oauth_client_ids` survives account deletion and carries no ownership relationship.

| Application type | Classification | Grant metadata | Token endpoint authentication | Redirect policy |
| --- | --- | --- | --- | --- |
| Web | Confidential | Authorization Code, optional Refresh Token | `client_secret_basic` | HTTPS. Development allows exact HTTP loopback URLs. PKCE S256 is required. |
| Single-page | Public | Authorization Code, optional Refresh Token | `none` | HTTPS. Development allows exact HTTP loopback URLs. PKCE S256 is required. Exact allowed web origins are optional. |
| Native | Public | Authorization Code, optional Refresh Token | `none` | HTTPS callbacks, reverse-domain private schemes or literal HTTP loopback IPs. PKCE S256 is required. |
| Machine-to-machine | Confidential | Client Credentials | `client_secret_basic` | No redirects, origins, identity scopes or refresh-token grant. |

Redirects are stored exactly as entered and capped at ten values of up to 1,024 characters per list. Authorization redirects, post-logout redirects and SPA origins have separate validators. HTTPS web callbacks require a canonical hostname. The validator rejects URL credentials, fragments, wildcards, malformed escapes, unsafe path separators, dot segments and obvious external targets in common redirect query parameters. A valid registered URL can still host an open redirect. Identra never fetches a registered callback, origin or branding URL. Native HTTP loopback callbacks use only `127.0.0.1` or `[::1]`. In the future provider, only the port may vary for these callbacks. Private schemes use reverse-domain notation. HTTPS app-link ownership and app distribution must be verified before enabling public OAuth. [OAuth 2.0](https://www.rfc-editor.org/rfc/rfc6749.html) · [PKCE](https://www.rfc-editor.org/rfc/rfc7636.html) · [Native apps](https://www.rfc-editor.org/rfc/rfc8252.html) · [Security BCP](https://www.rfc-editor.org/rfc/rfc9700.html) · [Client metadata](https://www.rfc-editor.org/rfc/rfc7591.html)

The scope registry supports `openid`, `profile`, `email`, `phone` and `offline_access`. Interactive clients start with `openid`; allowing offline access also requires the refresh-token grant. Configuration lists scopes a client may request. A future authorization request and the consent granted by an account must be evaluated separately. Phase 8 must explicitly allowlist profile claims and exclude country, age, date of birth and other sensitive information until there is a disclosure and consent policy. Machine clients will need separate resource-server scopes and audiences. [OpenID Connect Core](https://openid.net/specs/openid-connect-core-1_0.html)

## Authorization and API

| Permission | Owner | Admin | Developer | Viewer |
| --- | :---: | :---: | :---: | :---: |
| List applications and read configuration or logos | Yes | Yes | Yes | Yes |
| Create applications and change branding or OAuth configuration | Yes | Yes | Yes | — |
| Read organization and application audit activity | Yes | Yes | Yes | — |
| Enable, disable, archive or restore | Yes | Yes | — | — |
| Read credential status, generate, rotate or revoke | Yes | Yes | — | — |

The base path is `/api/v1/organizations/:organizationId/projects/:projectId/applications`. Use GET and POST on the base, and GET on `/:applicationId`. Each of these nested paths is relative to the application ID.

| Path | Methods |
| --- | --- |
| `/configuration` and `/branding` | PATCH with the current configuration version |
| `/enable`, `/disable`, `/archive`, `/restore` | POST with explicit confirmation |
| `/credentials` | GET for safe metadata and POST to generate |
| `/credentials/rotate` | POST with the active credential ID |
| `/credentials/:credentialId` | DELETE with explicit confirmation |
| `/logo` or `/logo/:revision` | POST raw image bytes or DELETE on the former. GET on the latter. |
| `/activity` | GET with optional `after` cursor |

GET `/api/v1/developer/scopes` returns the registry. Lists accept `q` and an `after` cursor and return up to 25 items. The app detail is the configuration read response. All routes inherit the authenticated session and no-store policy. Writes apply origin and session-bound CSRF checks. OAuth configuration, credential and lifecycle changes also require recent authentication. Tenant writes lock the user's session/account and workspace revision in the same MongoDB transaction, then check current membership, project and application IDs. The application collection enforces unique application IDs and Client IDs and indexes organization/project/application lookups. Limits are 100 applications per workspace and 50 per project, including archives.

## Credentials and lifecycle

Node crypto generates 256 random bits for each secret. AES-256-GCM encrypts it with a dedicated 32-byte key, random 96-bit nonce and authenticated tenant, project, application, client and credential identifiers. The MongoDB document stores a key ID, ciphertext, nonce and authentication tag. Set `OAUTH_CLIENT_SECRET_KEY_ID` and `OAUTH_CLIENT_SECRET_KEYS` on every backend. The second field contains a JSON object of key IDs to 64-character hex values. Configure an independent key, distinct from session and OTP secrets. With no keyring, the API still supports public clients and returns a service error when a confidential credential is requested.

To rotate encryption keys, distribute the new key in every instance's keyring, then switch the active key ID. Existing credentials remain decryptable using their recorded IDs. Rotate existing client secrets before retiring their old encryption keys and include backups in the retirement plan. Production should move key access to a restricted secret manager or use KMS-backed envelope encryption. Identra exposes plaintext only in the successful generation or rotation response. The console keeps it in the one-time modal and never persists it. Logs, audits, Redis, list/detail responses and notification messages exclude secret material.

Clients start disabled. To enable a client, supply a valid OAuth configuration and an active credential for confidential clients. Generate when no current secret is active, rotate by matching the current credential ID, or revoke by its ID. Rotation replaces the previous secret immediately. Expiry is optional and enforced at resolution. Revocation erases ciphertext. Disabling preserves credentials and configuration. Archiving revokes the secret and retains the public Client ID. Restoration returns the application in a disabled state. An archived parent blocks eligibility and edits while preserving the child record. Personal workspace deletion removes associated applications and schedules logo cleanup, while permanent Client ID reservations remain. Organization audit history records settings and lifecycle events and the workspace owner receives throttled credential alerts after commit.

## Provider, Redis and Cloudinary boundaries

`resolveClientConfiguration` is an internal service. It checks the current application, parent project and organization and credential state in a MongoDB snapshot. It returns validated protocol metadata and the configuration version. It decrypts a current secret solely for a future in-process adapter call. Installed `oidc-provider` 9.16.1 compares the submitted Basic credential against the original client secret. This storage design supports that API without modifying provider internals. [oidc-provider documentation](https://github.com/panva/node-oidc-provider)

Redis remains in the HTTP quota path. App writes use scoped quotas and fail closed during Redis outages. MongoDB holds all metadata and credential state. There is no Redis client cache or write spanning Redis and MongoDB. Phase 8 must address oidc-provider's own client caching and version or eligibility checks at execution time, including parent archive, revocation, rotation and in-flight exchanges. The client adapter must enforce scope, PKCE, consent and audience policy separately. Add revocation and grant cleanup for actual tokens, verified application publication, and resource-server policies before distribution.

Cloudinary stores application logos as authenticated 256 × 256 WebP images under a separate application path. Uploads are checked and decoded on the server. The logo API rechecks workspace membership and relays image bytes through Identra. The existing MongoDB cleanup queue reserves a cleanup job before upload, retains the asset only in the successful application transaction and retries deletion of orphaned or replaced items. Logo verification, provider credentials and production backup policy need deployment validation. [Cloudinary upload API](https://cloudinary.com/documentation/image_upload_api_reference)
