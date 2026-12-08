# Identra security verification

## Phase 8–10 requirements re-audit

**15 scenarios passed, with zero failures or skips.** The Node reporter counted 16 passing entries including the parent suite. The run used Node.js 24.23.0 LTS, MongoDB 8.0.18 on an isolated replica set, a loopback-bound Redis fixture, synthetic accounts and clients, simulated SMTP and password screening, and Chromium against the production frontend bundle. It used two actual relying-party example processes and one additional provider process during the signing-key rollover check.

| Executed scenarios | Verified outcomes |
| --- | --- |
| Discovery, mandatory PKCE, public JWKS, code replay, native client and claim minimization | Correct issuer and S256 metadata, public-only key fields, missing challenge and invalid redirect rejected, one successful concurrent exchange, native loopback port variation and scoped UserInfo with stable subject. |
| SSO, explicit and incremental consent, fresh requests and independent grants | Silent success and silent errors as applicable, first and incremental permissions, explicit denial, forced login, `max_age=0` and separate client token families. |
| Refresh rotation, replay retirement, and client revocation ownership | New refresh token, replay retirement and UserInfo denial, wrong-client isolation, and owning-client token revocation. |
| Cross-process persistence and signing-key rollover | Shared persisted code across two provider processes, old and new `kid` verification during overlap, one-time exchange, and rejected expired code. |
| Client secret rotation, revocation and application disable | Rotated secret continued serving its registered client, old credential and authorization became unusable, and application disable invalidated opaque access. |
| Both independent relying-party examples | Confidential web and public SPA authenticated in Chromium. Both consumed and verified signed ID Tokens and retrieved UserInfo. The second app reused the central browser sign-in. Local web-app logout preserved the central session. |
| Developer Console, grant details and bulk revocation | Walked Workspace → Projects → Project → Applications → Application. Verified Credentials, OAuth configuration and live Integration endpoints without plaintext secrets. Opened real grant details, checked tenant and cross-account isolation and CSRF, and removed selected/all access to block UserInfo and refresh. |
| RP logout, account switching and central multi-tab logout | Rejected an unregistered redirect. Accepted the registered logout return, cleared central authentication and left an existing grant usable. Account switching required new credentials. Account-wide logout updated two tabs, and expiry blocked silent SSO. |
| TOTP enrollment, one-time display and replay | Browser used real QR/manual setup, then password and TOTP. Codes could be copied or downloaded and disappeared after dismissal. The seed was encrypted. Pending password proof could not access protected APIs, and expired/replayed TOTP steps failed. |
| WebAuthn, management metadata and signed assurance | Browser enrolled two credentials with virtual internal/USB authenticators. Tested passwordless sign-in, password-plus-passkey completion, rename, foreign-account and CSRF denial, replay, different and expired challenges, removal and signed ACR/AMR/authentication time. |
| Recovery concurrency, regeneration and step-up | One recovery code succeeded once across concurrent contexts, while recovery assurance was rejected on nine sensitive routes and silent OAuth. Browser passkey step-up downloaded account data and rotated CSRF. Regeneration retired earlier codes and exposed new codes once. |
| Factor cancellation, replacement and last-factor preservation | Browser canceled TOTP setup, replaced the authenticator, removed it with a passkey still available, and could not remove the last credential. |
| Six viewports, themes, keyboard and titles | Captured and reviewed before and after views at 1920, 1440, 1024, 768, 390 and 320 px. Checked light and dark, no horizontal overflow, keyboard navigation and titles. Axe reported zero violations on the smallest dark and wide light security overview. |
| Signup, password reset and service recovery | Simulated email OTP signup and single-use proof, password reset that preserved MFA, and fail-closed health/auth responses during Redis or MongoDB disconnection. Reconnection restored health. |

The earlier attempts surfaced test locators that disagreed with the rendered Console field names and an unauthenticated fixture used for a foreign-account assertion. The final runner waited for the actual redirect input, established the foreign session explicitly and passed those checks. Previous phase runners had already been removed. This re-audit rebuilt the listed regression scenarios and used the actual example applications. [Requirement matrix](FEATURE_COMPLETENESS_MATRIX.md)

Exact main commands used the Node 24 executable. From `backend`, run `node .reaudit.mjs --before` for the original UI capture and `node .reaudit.mjs` for the final suite. From `frontend`, run `node ./node_modules/eslint/bin/eslint.js .` and `node ./node_modules/vite/bin/vite.js build`. `node --check` passed on 96 backend and example JavaScript files, `git diff --check` passed, and `npm audit --json` reported zero known vulnerabilities in backend, frontend and examples. The runner, synthetic key files, screenshots and disposable services were removed after verification.

Production TLS and CSP, physical authenticators and real mobile browsers, live SMTP and Cloudinary, replica-set failover, multi-instance production key rollout, and formal conformance were outside this run. [Re-audit](PHASE_8_9_10_AUDIT.md) · [UI verification](UI_UX_AUDIT.md)

## Combined Phase 8, 9 and 10 regression

The combined runner reported **14 passes, zero failures and zero skips**, counting 13 scenarios and their parent suite. It ran on Node.js 24.23.0 LTS with an isolated MongoDB 8.0.18 replica-set database and Redis 8.12.1 namespace, mock SMTP and password screening, and synthetic accounts and keys. Chromium used the production frontend build and exercised the confidential Express example and public SPA as independent clients.

| Executed scenario | Observed result |
| --- | --- |
| OIDC and SSO | Discovery, public JWKS verification, UserInfo, two-client consent isolation and incremental consent passed. Two concurrent exchanges for the same authorization code produced one success. |
| Connected Applications and refresh | Cross-account revocation was denied. Revocation blocked UserInfo, a different client could not revoke the token, and reusing a rotated refresh token retired that token family. |
| Account switch and central logout | Switching required new authentication and preserved relying-party state. RP-Initiated Logout rejected an unregistered redirect and ended the matching central browser session without removing the independently authorized grant. |
| Real examples | Chromium signed in via the confidential app and then via the SPA popup using SSO. Both verified signed tokens and retrieved UserInfo. The confidential application's local sign-out left the central session active. |
| Registration and recovery | Email OTP and one-use signup proof supported registration with optional profile fields. Password reset invalidated sessions and left enrolled MFA in place. |
| TOTP and challenge controls | Enrollment verified the code and stored the secret encrypted. Cross-account enrollment, pre-MFA account access, an expired challenge, wrong origin and TOTP replay were rejected. |
| Recovery and step-up | Concurrent use of the same recovery code produced one success. The recovery session could not regenerate codes or authorize an MFA OIDC request. Password plus a fresh TOTP rotated the session credential and CSRF token, and signed ID Tokens carried the verified `acr`, `amr` and `auth_time`. Removing the last authenticator was rejected. |
| Passkeys and UI | Chromium's virtual authenticator enrolled a discoverable credential, signed in without a password, completed password-plus-passkey login and verified a sensitive account export. The mobile security screen fit the viewport and axe reported zero violations on that screen. Recovery codes were shown once in the browser workflow and auth left no items in local or session storage. |
| Dependency failure | Disconnecting Redis or MongoDB made applicable health and authentication endpoints fail closed. Reconnecting restored readiness. |

The first expanded tests identified a missing `amr` claim mapping and an Origin failure on the confidential example's same-origin logout form. The implementation now maps the provider's authenticated methods to `openid` and uses the same-origin referrer policy on the example so its exact Origin check works for browser submissions. Both behaviors passed the rerun.

The runner, source checks, lint and build used the Node.js 24 LTS executable. From `backend`, the temporary suite ran with `node .combined-verify.mjs`, and `node --check` passed on all 92 backend source files. From `frontend`, `node ./node_modules/eslint/bin/eslint.js .` and `node ./node_modules/vite/bin/vite.js build` passed. The examples passed `node --check confidential-web-app/server.js` and `node --check public-spa/main.js`. `npm audit --json` returned zero known vulnerabilities in `backend`, `frontend` and `examples`. The runner, browser screenshot and isolated verification services were removed after use.

Source review covered production origin and cookie settings, secret key separation, account-version checks and factor retention, grant eligibility and no-store responses. Physical security keys, native mobile browsers, a public HTTPS ingress, production SMTP and Cloudinary, fleet-wide failover and coordinated signing-key rollover were outside this run. The previous phase runners had already been removed. This run recreated the listed regression scenarios. OpenID conformance and a production policy for total factor loss remain open. [Production controls](SECURITY.md) · [Assurance policy](docs/AUTHENTICATION_ASSURANCE.md)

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
