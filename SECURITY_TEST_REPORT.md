# Identra security verification

## Phase 8 OpenID Connect

The final runner reported **12 passes, zero failures and zero skipped cases**, counting 11 scenarios and their parent suite. It used the official Node.js 24.23.0 LTS Windows binary, isolated MongoDB 8.0.18 and Redis 8.12.1, synthetic accounts and clients, simulated SMTP and password screening, and Chromium against the production Identra frontend build.

| Executed scenario | Result |
| --- | --- |
| Discovery and confidential client | Canonical issuer and public JWKS matched signed RS256 tokens. OIDC audience, nonce, authentication time and UserInfo subject were checked. Private claims were withheld from ID Tokens and restricted profile data was absent from UserInfo. |
| Public client | SPA authorization completed with S256, no secret and its exact CORS origin. The client received no refresh token for this configuration. |
| Code use and expiry | Rejected missing PKCE, wrong verifier, unregistered redirect and expired code. Two simultaneous exchanges produced one successful response. |
| Refresh and revocation | Rotation produced a new token. Replaying the old token invalidated the family and its UserInfo access. RFC 7009 revocation invalidated an active access token. |
| Consent and client lifecycle | Denied consent produced a protocol error. An anonymous silent request returned `login_required`. A disabled application could not exchange a previously issued code. |
| Interactions | Exercised fresh-login and maximum-age checks, CSRF origin validation, browser-cookie binding and expiry. |
| Multi-process persistence | A second provider process read the same MongoDB code and published the same public keys. Cross-process exchange returned one success. |
| Dependencies and account regression | Redis outage produced `503`. Reconnection restored discovery. Signup, email verification, sign-in, password recovery and session invalidation passed with the provider mounted. |
| Real relying parties | Chromium completed both the confidential Express demo and the public SPA demo with `openid-client`, including consent, signed ID Token validation and UserInfo retrieval. Checked public demo browser storage and reviewed desktop and mobile consent renders. |

Frontend lint and build, backend and example syntax checks, and all three dependency audits passed. Earlier temporary phase runners were unavailable. The focused account regression above was recreated. The disposable Phase 8 suite ran with `node --test .phase8-verify.mjs` from `backend`, and the temporary runner and isolated services were removed afterward.

The suite used a shared key file in two processes. A production key rollover, full replica-set failover, live Cloudinary, manual assistive-technology testing and OpenID conformance certification were outside the run. Node.js 26.12.1 ran earlier checks with a provider runtime warning. The final run used Node.js 24.23.0 LTS. [Integration guide](docs/INTEGRATION_GUIDE.md) · [Token lifecycle](docs/TOKEN_LIFECYCLE.md)

## Phase 7 security verification

The final runner reported **9 passes, 0 failures and 0 skipped cases**, counting eight scenarios and the parent suite. Node.js 26.12.1 ran against a disposable MongoDB 8.0.18 replica-set database and Redis 8.12.1. The fixture used synthetic Identra accounts, mocked SMTP, compromised-password screening and Cloudinary calls. Chromium exercised the production frontend through the real application backend.

| Executed scenario | Evidence |
| --- | --- |
| Application hierarchy and roles | Concurrent creation returned distinct Client IDs. Wrong-tenant and wrong-project combinations returned generic unavailable responses. Viewer creation and mass assignment were denied. |
| Redirects, scope and configuration | Checked malformed and unsafe URI forms, native custom scheme and loopback policy, exact callback persistence, incompatible scopes and origins, identity-free machine metadata, rejected overrides of PKCE and auth method, and stale configuration rejection. |
| Confidential credentials | Checked owner/admin issuance, recent-authentication gate, CSRF and foreign-origin rejection, encrypted MongoDB storage and one-time response. Concurrent rotations produced one success. Expiry and revocation invalidated eligible client resolution. Ordinary credential APIs, Redis keys, audit responses and mocked email were checked for exposure. |
| Lifecycle and installed provider | An archived project blocked management mutations and client resolution. Archive and restore produced disabled restored state. Loaded native and machine client metadata into oidc-provider 9.16.1 in-process. Verified native loopback port matching with exact paths and Basic secret comparison. |
| Cloudinary branding | Checked unauthorized upload and deletion, cross-application reads, SVG and size rejection, private WebP retrieval, preserved asset on failed replacement and cleanup of abandoned assets. |
| Revocation, rollback and dependency outage | Concurrent membership removal ordered with an application create attempt and subsequent access was denied. Simulated audit persistence failure rolled back both application and ID reservation. Redis disconnect yielded 503, and reconnect restored access. |
| Regression | Recreated signup, email verification, login, recovery, session invalidation, avatar, personal workspace creation and archive, and account deletion. Verified the deleted workspace's app and images were cleaned up while the public Client ID reservation persisted. |
| Browser | Created a production web client, opened configuration with the keyboard and saved redirect changes, generated and rotated a secret, verified the plaintext did not survive a reload or appear in browser storage, uploaded and removed a logo, enabled, disabled, archived and restored an application, checked viewer restrictions, switched workspaces, and verified expired-session login redirect. Reviewed desktop light and mobile dark renders. |

Frontend lint, production build, backend and frontend npm audits, and Git whitespace checks passed. Earlier temporary phase runners were unavailable under the project's cleanup workflow. The Phase 7 regression scenario above was recreated for this run, and its disposable harness and services were removed afterward.

Source review additionally covered field allowlists and React text rendering, the absence of remote URL verification, the bounded image pipeline, tenant write serialization, and omission of secrets from error logging. The verification run did not use live Cloudinary, public ingress, production SMTP or multi-instance failover. Protocol endpoints, execution-time token and consent checks, and provider cache invalidation belong to Phase 8. The existing development Docker Redis service binds to all host interfaces, and its external reachability was not tested. Use the documented private network configuration before public deployment. [Architecture and deployment requirements](OAUTH_CLIENT_ARCHITECTURE.md)
