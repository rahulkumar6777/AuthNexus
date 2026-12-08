# Authentication assurance

The central session stores `authTime` and `amr`, established by the backend after verifying credentials. Session rotation during reauthentication replaces the cookie and CSRF token and updates authentication time. Idle and absolute session lifetime are governed separately. OAuth copies authentication time and the actual methods through the provider session and authorization code to signed ID Tokens.

| Identra assurance | Methods recorded | Accepted as higher assurance |
| --- | --- | --- |
| `urn:identra:acr:password` | `pwd` | Password-authenticated operations with no enrolled MFA. |
| `urn:identra:acr:mfa` | `pwd`, `otp`, `mfa` | Sensitive operations when recent and an OIDC MFA request. |
| `urn:identra:acr:passkey` | `webauthn`, `mfa`, and `pwd` if a password was also checked | Sensitive operations when recent and OIDC passkey or MFA requests. |
| `urn:identra:acr:recovery` | `pwd`, `recovery_code`, `mfa` | Account recovery and recent replacement-factor enrollment. OAuth and protected mutations require fresh stronger proof. |

These are local Identra values. `webauthn` and `recovery_code` are Identra method identifiers. A relying party uses `acr_values` for acceptable classes and validates the returned `acr`, `amr` and `auth_time` when its policy depends on them. An unsatisfied request requires interaction and results in `login_required` under `prompt=none`. Unknown-only requests are rejected when parsed by the policy. The provider rechecks the central session's assurance and authentication time before reusing provider state.

Email changes, export, account deletion, consent revocation, credential issuance and rotation, organization ownership actions and factor management use the shared recent-authentication policy. Password change also requires it when the account has MFA. TOTP step-up verifies the password and a new TOTP step. A user-verified passkey can step up on its own. The default recent-authentication window is five minutes. [OIDC Core](https://openid.net/specs/openid-connect-core-1_0.html) · [NIST authenticator guidance](https://pages.nist.gov/800-63-4/sp800-63b.html)
