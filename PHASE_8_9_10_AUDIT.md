# Identra Phase 8, 9 and 10 re-audit

The re-audit covers the standalone Phase 8 and combined Phase 8–10 requirements and the supplemental UI and verification deliverables. The matrix groups duplicate requirements into testable checks and records separate backend, frontend and verification status. [Feature completeness matrix](FEATURE_COMPLETENESS_MATRIX.md) · [UI audit](UI_UX_AUDIT.md) · [Security test report](SECURITY_TEST_REPORT.md)

## Before and after

| Phase | Already present | Missing or broken before review | Implemented or corrected |
| --- | --- | --- | --- |
| 8 | Authorization Code with PKCE, discovery, RS256 JWKS, dynamic client registration, opaque tokens, refresh, revocation, persistent provider state and two integration demos | Endpoint data was in the application overview. Discovery failures disappeared from the console. The machine client description implied available token issuance. | Added a dedicated Integration tab with discovery, callback and PKCE guidance. Verified both demos, client secret rotation and revocation, native loopback exchange, and signing-key rollover across two processes. |
| 9 | Central SSO, account switching, consent, persisted grants, application and bulk revocation and RP-Initiated Logout | Connected Applications lacked an owner-scoped detail endpoint and view. Chooser and consent had a generic title and weaker account hierarchy. | Added grant details, improved chooser and consent labels, and exercised SSO, grant revocation and logout in the browser and API. |
| 10 | TOTP, passwordless and password-plus-passkey authentication, MFA challenge, recovery codes, step-up and assurance | Two-step status used the number of factors. Passkeys could not be renamed. Recovery issuance dates and intentional export were absent. Management was combined on one screen, and browser titles were stale. | Separated policy and methods, added dedicated views, passkey labels and credential class, issuance timestamps, setup cancellation and one-time export. Preserved proof, CSRF, account ownership and last-factor protections. |

## Security findings

- The concrete security-related defect was a misleading account MFA status. The baseline could display **On** when a factor row existed independently of the password policy. The new endpoint reads the policy flag enforced by login and returns enrolled methods independently. The baseline fixture reproduced the discrepancy and the revised view was tested with enrolled factors. No server-side MFA bypass was demonstrated. [Policy API](backend/src/modules/mfa/mfa.routes.js) · [UI evidence](UI_UX_AUDIT.md)
- The new rename and grant-detail routes enforce account ownership. The tests check missing CSRF on rename and foreign account access to both objects. A rename changes the display label and keeps the credential and session generation valid. Removal and regeneration still require appropriate recent assurance and advance the account generation. [MFA service](backend/src/modules/mfa/mfa.service.js) · [Grant API](backend/src/modules/oidc/connected-applications.js)
- The executed defensive cases established no backend authentication bypass. Coverage is limited to the documented local workflows and reviewed source. [Security test report](SECURITY_TEST_REPORT.md)

## Completion judgment

| Phase | Requirements | Complete | Partial | Missing | Broken | Backend only | Frontend only | Not tested | Deferred |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 8 | 27 | 21 | 3 | 0 | 0 | 0 | 0 | 1 | 2 |
| 9 | 15 | 10 | 3 | 0 | 0 | 0 | 0 | 0 | 2 |
| 10 | 24 | 18 | 4 | 0 | 0 | 0 | 0 | 1 | 1 |

These counts use the final result column of the 66 phase-specific matrix rows. The partially implemented rows identify remaining frontend, deployment or verification scope. Missing frontend integrations and broken behaviors found before the review are listed in the before-and-after table.

- **Phase 8:** The local interactive OAuth/OIDC criteria are met for the demonstrated web and SPA flows, and the native loopback protocol works against an isolated registered client. Public deployment conformance, native OS behavior and pairwise subject migration remain open. M2M issuance and introspection require a resource authorization model.
- **Phase 9:** Local SSO, account switching, consent, grant details, revocation and the documented logout behavior work in the tested scenarios. The model still uses one central browser account. Front-channel and back-channel logout and publisher verification are deferred.
- **Phase 10:** The tested TOTP, WebAuthn, recovery code, factor management, step-up and assurance flows work. Physical authenticators, native mobile behavior, production factor-key recovery and assisted recovery after total factor loss remain open.

## Production blockers

Validate canonical HTTPS ingress, proxy header trust, production cookie and CSP behavior, live security-email delivery, MongoDB and Redis failover, coordinated signing-key rollout, protected TOTP key backups, physical authenticators and OpenID conformance. Assisted recovery requires a policy for verifying account ownership when every method is lost. Current public pseudonymous subjects require a compatible migration for pairwise deployment. [OIDC Core](https://openid.net/specs/openid-connect-core-1_0.html) · [OAuth security practices](https://www.rfc-editor.org/rfc/rfc9700.html) · [RP-Initiated Logout](https://openid.net/specs/openid-connect-rpinitiated-1_0.html) · [SimpleWebAuthn verification](https://simplewebauthn.dev/docs/packages/server/)
