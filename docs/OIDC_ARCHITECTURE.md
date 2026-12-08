# Identra OpenID Connect architecture

Identra mounts oidc-provider 9.16.1 on the canonical browser origin from `FRONTEND_URL`. The verified runtime is Node.js 24 LTS. Set `OIDC_ISSUER_URL` to the same origin and mount `OIDC_KEYS_FILE` on every backend instance. Production uses HTTPS and the existing trusted-ingress checks. The application derives issuer URLs from configuration, and rejects protocol requests with a different Host. The frontend development proxy forwards `/oauth/*`, `/.well-known/*` and the interaction data routes. Production should use the same split. Servicing `/oidc/interaction/:uid` itself requires the React route fallback.

| Endpoint | Purpose |
| --- | --- |
| `GET /.well-known/openid-configuration` | OIDC discovery |
| `GET /.well-known/oauth-authorization-server` | OAuth authorization server metadata |
| `GET /oauth/authorize` | User authorization |
| `POST /oauth/token` | Authorization code and eligible refresh token exchange |
| `GET or POST /oauth/userinfo` | User claims for a valid access token |
| `GET /oauth/jwks` | Public RS256 verification keys |
| `POST /oauth/revoke` | Revocation by the client that owns the token |
| `GET or POST /oauth/logout` | RP-Initiated Logout request |
| `POST /oauth/logout/confirm` | Provider logout confirmation |

The provider resolves web, SPA and native clients registered in the Developer Console. Web clients use `client_secret_basic`. Public clients use `none`. Every authorization code flow requires PKCE S256. Identra uses the provider's exact registered redirect matching, including the native loopback port exception for otherwise identical callbacks. Configured SPA origins control client CORS. Machine-to-machine registration remains available for future configuration. Client Credentials execution and introspection require a resource-server authorization model. Dynamic registration, remote client metadata, implicit, password and device grants are disabled. [oidc-provider](https://github.com/panva/node-oidc-provider) · [OAuth security best practice](https://www.rfc-editor.org/rfc/rfc9700.html) · [OIDC Discovery](https://openid.net/specs/openid-connect-discovery-1_0.html)

## Login and consent

The provider saves validated requests and issues path-scoped signed interaction cookies. Identra loads the interaction by its browser cookie, matches the route ID, and resolves the existing account session before displaying or completing it. Login and signup continuation use an internal interaction path. Completion requires a same-origin POST and the central session's CSRF token. A conditional MongoDB write claims the interaction before the decision is submitted, and a second conditional write enforces one resume. Some interactions interrupted mid-submission need to restart at the relying party.

The provider browser session tracks the central account, browser session, methods and authentication time. Identra reuses that session for eligible requests. Explicit login, stale maximum age and stronger assurance can require fresh authentication. The session's proven methods supply `acr` and `amr` and its authentication timestamp supplies `auth_time`. Consent displays current registered app and publisher data and reads requested permissions from the provider interaction. An application change or ineligible account makes previously bound grants unavailable. [SSO architecture](SSO_ARCHITECTURE.md) · [Consent management](CONSENT_MANAGEMENT.md) · [Assurance policy](AUTHENTICATION_ASSURANCE.md)

## Claims

Third-party `sub` is a new, random public pseudonym stored separately from the internal Identra ID. It is stable across profile or email changes. The public pseudonym is shared across clients in this phase. Pairwise subject support needs an explicit sector policy for clients with multiple redirect hosts and a migration plan for existing subjects.

| Scope | Data |
| --- | --- |
| `openid` | Stable subject and required OIDC token metadata |
| `profile` | Name, given name, family name, preferred username, locale, zoneinfo and updated_at when available |
| `email` | Email address and actual verification status |
| `phone` | Phone number and actual verification status when available |
| `offline_access` | Permission to request refresh tokens from eligible clients with consent |

Profile claims are returned through UserInfo. Private avatar URLs, country, age and birth date are withheld pending a specific disclosure and access policy. Management APIs still require a central browser session. [OIDC Core](https://openid.net/specs/openid-connect-core-1_0.html)
