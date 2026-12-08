# Identra security audit

## Summary

### Phase 8–10 re-audit

The account UI previously inferred MFA policy from factor count. It now displays the policy enforced by the backend independently of enrollment. The re-audit added account-scoped credential rename and connection detail routes, validated signing-key overlap across provider processes, and exercised native loopback, both relying-party demos, connected-grant revocation and the credential lifecycle. See the published coverage and remaining production boundaries. [Re-audit](PHASE_8_9_10_AUDIT.md) · [Verification evidence](SECURITY_TEST_REPORT.md)

### Phases 9 and 10

The combined regression verified account switching, incremental consent, grant revocation, RP-Initiated Logout, TOTP, recovery codes, passkey authentication, step-up and OIDC assurance. The browser run also exercised both relying-party examples and reviewed mobile Account Center security. The report records the security fixes, environment and remaining production checks. [Combined verification report](SECURITY_TEST_REPORT.md)

### Phase 8 OpenID Connect

The final local suite ran on Node.js 24.23.0 LTS with MongoDB 8.0.18, Redis 8.12.1, synthetic accounts and isolated registered clients. Chromium completed Identra sign-in and consent for the independent confidential web and public SPA example applications. Both examples exchanged codes, verified ID Token signatures with the published JWKS and showed matching UserInfo claims. The [verification report](SECURITY_TEST_REPORT.md) records the exercised security boundaries and coverage limits.

Source review covered conditional authorization-code consumption, refresh-token replay invalidation, live grant eligibility and the separation of provider persistence from Redis quotas. During browser verification, cross-origin browsing context isolation detached the SPA popup reference. Replacing opener-dependent completion with a state-scoped same-origin callback channel kept tokens in memory and allowed the browser example to complete. Local development discovery and JWKS also returned successfully from the configured canonical issuer.

Production TLS ingress, operational key rotation, Redis and MongoDB failover, live provider-side branding delivery and OpenID conformance certification remain outside this verification. [Provider architecture](docs/OIDC_ARCHITECTURE.md)

### Redis API quota isolation

The API previously used one Redis IP quota for every versioned request, so ordinary polling and media reads could exhaust the same budget as login or account changes. API admission now selects one independent workload quota. The existing endpoint-specific limits remain in place. The Express stores expose their independent namespaces so layered checks on the same request are distinguished.

The isolated MongoDB and Redis run reported seven passes, including six scenarios and their parent suite. It verified shared counters across two Node processes, 112 successful mixed session and Console requests past the old aggregate limit, independent read and write quotas, separate media limits, the existing signup send/resend cap, bounded unmatched requests, and fail-closed Redis outage behavior. The temporary test harness and disposable services were removed after verification.

### Phase 7 application management

The final Phase 7 runner reported nine passes, including its parent suite, with zero failures and zero skipped cases. Verification used isolated MongoDB 8.0.18 and Redis 8.12.1, synthetic users and tenants, mocked SMTP, compromised-password screening and Cloudinary responses, and Chromium against the production frontend build. Both npm audits reported zero known vulnerabilities, and frontend lint and build passed. The [verification record](SECURITY_TEST_REPORT.md) lists the exercised controls and coverage limits.

Source review confirmed that OAuth credentials are encrypted under a versioned keyring and that normal API responses, audit events, logs and Redis counters do not include secret material. Client resolution reads authoritative state and checks both parents. The installed provider was used to validate native loopback port behavior and the machine-to-machine metadata and Basic secret comparison. Phase 7 does not mount the provider or exercise protocol endpoints. [OAuth client architecture](OAUTH_CLIENT_ARCHITECTURE.md)

The current local Redis container publishes its port on all host interfaces. Actual remote reachability was outside verification scope. Phase 7 ran against a separate loopback-only Redis container. Before deployment, constrain the existing Redis network boundary and verify TLS, persistence and failover. Cloudinary delivery and retention were simulated. The provider also emitted a runtime support warning on the verification host's Node.js 26.12.1, so validate the eventual provider on a supported Node.js LTS release.

### Redis quotas and Cloudinary pictures

The final local run reported 10 passes, including the parent suite, with zero failures and zero skipped cases. Verification used Node.js 26.12.1, Redis 8.12.1 and a MongoDB 8.0.18 replica set on loopback. Cloudinary upload, download and deletion responses, email delivery and password screening were simulated with synthetic accounts and images.

- Two independent Node processes contended on the same Redis quota. They admitted five requests in total. Tests also verified expiry, hashed Redis key identifiers, the API and registration limits, the shared signup send/resend limit, `429` retry headers, and fail-closed behavior and recovery on Redis disconnect.
- The signup-to-login and recovery flows passed. Password reset invalidated the preceding session. MongoDB still holds the authoritative login and proof state.
- Avatar checks covered authenticated upload options, private server-side download signatures, owner-only access, WebP conversion, no-store responses, failed upload preservation, concurrent replacement, retryable cleanup, migration with a stable URL and cleanup after account deletion. Chromium uploaded, reloaded and removed a picture through the unmodified Account Center UI.
- Frontend lint and production build passed. Both npm audits reported zero known vulnerabilities at verification time. Temporary test files and disposable service data were removed.

The Cloudinary account was unconfigured locally, so live delivery, deletion and backup policy remain unverified. Production Redis authentication, TLS, failover and persistence also need deployment verification. [Redis production guidance](https://redis.io/docs/latest/develop/clients/nodejs/produsage/) · [Cloudinary upload API](https://cloudinary.com/documentation/image_upload_api_reference)

### Phase 6

The final backend run reported 13 passes, zero failures and zero skipped cases on Node.js 26.12.1 and MongoDB 8.0.18. The runner counted 12 scenarios and their parent suite. It used a disposable loopback replica-set database, synthetic accounts and tenants, simulated SMTP and simulated password screening. Earlier phase test runners had already been removed. This run recreated signup, login, profile and recovery regression coverage within the temporary Phase 6 suite.

| Evidence | Verified coverage |
| --- | --- |
| Local API requests | Versioned terms acceptance, same-origin and CSRF enforcement, tenant-scoped organizations, projects, activity and members, role boundaries and suspension, invitation recipient matching, expiry, resend, revocation and recipient quota, project lifecycle, and account deletion across personal and team workspaces. |
| Concurrent requests and transaction failure | Duplicate personal onboarding converges on one workspace. One of two concurrent invitation acceptances creates a membership. One concurrent ownership acceptance succeeds and one owner remains. Simulated audit persistence failure rolls back project creation. |
| Chromium against the production build | Personal and team onboarding, project creation, activity and archive/restore, keyboard workspace switching, invitation through signup and sign-in, explicit acceptance, viewer restrictions, browser credential storage, API retry, cross-tab sign-out and browser back navigation. Reviewed light and dark views and checked widths from 320 to 1920 pixels. |
| Source review | Tenant and session serialization, read and write authorization, account eligibility, audit allowlists, React text rendering, safe response and mail handling, memory-only frontend credentials and explicit invitation expiry independent of database TTL. |
| Build and dependencies | Frontend lint and production build passed. Both npm audits returned zero known vulnerabilities at verification time. |

During verification the signup completion action raced with its own fallback navigation and sent invited users back to signup. The completion action now routes to login before unmounting signup state. The browser retest completed explicit invitation acceptance. Review also found that replacing an expired invitation by deleting and reinserting its indexed recipient key could conflict within a transaction. The service now replaces the expired row in place with a fresh digest. The expiry test verified that the old token fails and a replacement can be issued.

Local verification covered bounded concurrent requests and simulated failures. Production proxy behavior, multi-instance load and failover, actual SMTP delivery and scanner behavior, and manual screen reader operation remain deployment verification work. Test-only runners and fixtures were removed, with the results consolidated here. [OWASP authorization guidance](https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html) · [MongoDB transaction production considerations](https://www.mongodb.com/docs/manual/core/transactions-production-consideration/) · [MongoDB TTL indexes](https://www.mongodb.com/docs/manual/core/index-ttl/)

### Phases 4 and 5

Defensive verification covered recovery proofs, concurrent password resets, transaction rollback, credential invalidation, two-inbox email changes, profile field allowlists, owned WebP avatars, pagination, recent-authenticated export and live account deletion. The browser regression caught an email-change transition that assumed the successful API response always included a data object. The UI now handles an empty success payload when moving to the new inbox step.

The backend runner reported 12 passed, zero failed and zero skipped on Node.js 26.12.1 and MongoDB 8.0.18 with simulated SMTP and password screening. The Chromium suite covered signup, recovery, password change, profile, avatar, export, email change, deletion, cross-tab invalidation, network retry and six viewport widths. Frontend lint and the production build passed, and both npm audits reported zero known vulnerabilities at verification time. Test files, test commands and the standalone test report were removed afterward.

Recovery request processing provides identical success bodies for eligible, unknown and ineligible email addresses, reuses atomic abuse quotas, and dispatches mail asynchronously. Eligibility checks and database writes can still differ in execution time. No production timing guarantee was tested. OTP delivery is bounded and best effort. If the queue is saturated the user can retry after cooldown. Password screening is fail-closed and uses a padded hash-prefix request. [OWASP recovery guidance](https://cheatsheetseries.owasp.org/cheatsheets/Forgot_Password_Cheat_Sheet.html) · [Pwned Passwords range queries](https://haveibeenpwned.com/API/v3#PwnedPasswords)

Avatar storage is private, with a fixed input limit, format/signature checks, pixel bounds and metadata-stripping re-encoding. Production should patch the native decoder and validate ingestion capacity. The upload implementation does not make image parser bugs impossible. [OWASP file upload guidance](https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html)

Hard deletion covers live records in the transaction. Operations teams must define backup expiry, safe restore, and privacy disclosures. Queued SMTP delivery cannot be recalled. Use first-party HTTPS deployment endpoints and review rate quotas and retention before enabling public account operations. Live SMTP, the production screening endpoint, production ingress and manual assistive-technology checks were outside the local verification.

### Phase 3

Reviewed seven additional routes covering login, authenticated profile access, and session management. The suite verified shared admission in two independent Node processes, account cooldown, bounded KDF work, password rehash concurrency, cookie and CSRF handling, revocations, database rollback and disconnects, and OTP registration regression. Production-mode HTTP tests checked fail-closed ingress headers and cookie attributes using a simulated authorized proxy connection.

The final backend run reported 17 passed, zero failed, and zero skipped on Node.js 26.12.1 and MongoDB 8.0.18 with simulated SMTP. Chromium passed the signup-to-logout flow on desktop and mobile, including cross-tab logout and network-error recovery. Frontend lint and build passed, and both npm audits reported zero known vulnerabilities at the time of verification. The test code, npm test commands, and standalone test report were removed after verification.

**Corrections during verification.** The installed MongoDB driver reports that its connection-level `timeoutMS` setting has no effect. The configuration now uses supported socket, selection and pool wait timeouts. Concurrent login requests carrying the same previous browser token are serialized through the user record and retain one active replacement. The concurrency suite checks both resulting tokens. The production ingress fixture uses a local HTTP client that preserves explicit Host headers.

**Remaining risks.** Fixed login windows permit a burst around a window rollover. Users may receive a generic retry response even with correct credentials while the shared capacity is exhausted. Per-process KDF limits require capacity planning across replicas. Revocation applies to subsequent requests. Sensitive mutations recheck session state in the transaction. Forwarded headers are accepted only from configured peers, so infrastructure must enforce this boundary and strip client-supplied headers. Database backups, application tracing and proxy logs must exclude credential bodies and cookies. Notification delivery is best effort after commit. The suite does not establish network timing indistinguishability or production deployment readiness.

### Prior signup audit

Six public endpoints were reviewed. Source review covered Express middleware and routing, all signup handlers, models and indexes, mail delivery, startup, response serialization, utilities, environment schema, and the npm lockfile. Dynamic checks used synthetic inputs, simulated SMTP and a loopback MongoDB 8.0 replica set. The scope was defensive code review and control verification. Exploit reproduction, active vulnerability scanning, and network or timing attack measurements are marked NOT TESTED.

| Classification | Critical | High | Medium | Low |
| --- | ---: | ---: | ---: | ---: |
| Confirmed application hardening findings addressed | 0 | 0 | 1 | 2 |
| Confirmed package advisories addressed | 0 | 0 | 2 | 0 |

Severity for application findings reflects practical consequences and preconditions from source review. No CVSS vector is assigned to the source findings because deployment behavior and exploitability were not established. The npm report grouped both advisories into the vulnerable transitive package and its affected direct development dependency. See the [threat model](THREAT_MODEL.md).

The final test run reported 12 passed, zero failed, and zero skipped on Node.js 26.12.1 and MongoDB 8.0.18 with simulated SMTP. The test suite and npm test scripts were removed after verification.

## IDN-01 · Bound password hashing work · Medium · CWE-400 / OWASP API4

- **Location and scope** — [Registration service](backend/src/modules/auth/auth.service.js#L9), POST /api/v1/auth/register.
- **Evidence and impact** — The original service submitted a 64 MiB Argon2id task for each request passing the token precheck. Source inspection showed no process-level admission limit on queued password work. A valid signup credential was required, and per-IP throttling already applied. Operational exhaustion was NOT TESTED.
- **Implemented fix and expected behavior** — Limit password hashing to two active calls per process. Excess work receives 503 with Retry-After. Release the slot in finally and leave the token eligible for retry.
- **Retest** — A bounded synthetic worker fixture verified the response and retry without generating uncontrolled load. The Argon2 configuration stayed at 64 MiB, three passes and parallelism one.

## IDN-02 · Apply auth cache policy before parsing · Low · CWE-525

- **Location and scope** — [Express setup](backend/src/app.js#L30), /api/v1/auth.
- **Evidence and impact** — Router-level no-store executed after JSON parsing, CORS and the API limiter. Earlier responses missed the declared auth cache policy. Observed handlers returned generic early errors, so disclosure through shared caching was NOT TESTED.
- **Implemented fix and expected behavior** — Apply no-store at the auth mount before CORS, rate limiting and body parsing.
- **Retest** — Contract case checked an early malformed-body response and a successful token response for no-store.

## IDN-03 · Reject malformed Unicode passwords · Low · CWE-176

- **Location and scope** — [Registration validator](backend/src/modules/auth/auth.validator.js#L41), POST /api/v1/auth/register.
- **Evidence and impact** — The schema counted JavaScript code points without checking Unicode well-formedness. UTF-8 conversion can replace malformed UTF-16 with replacement characters, losing the distinction between input strings. Existing password hashes have no encoding migration in this scope.
- **Implemented fix and expected behavior** — Reject malformed Unicode at password creation. Keep the existing interpretation of well-formed passwords.
- **Retest** — Validation rejected an ill-formed fixture and accepted a valid retry with the same signup token.

## IDN-04 and IDN-05 · Development dependency advisories · Medium

- **Location and precondition** — [Package manifest](backend/package.json#L35) and [lockfile](backend/package-lock.json), nodemon's dev-only minimatch path. No public application endpoint imports nodemon.
- **Evidence and impact** — npm initially reported the installed minimatch 10.2.6 as affected by glob amplification (CWE-405) and escaping semantics (CWE-116). The latter advisory reported CVSS 5.4. The amplification advisory had no scored vector in the audit output. App-specific exploitability was NOT TESTED. [Amplification advisory](https://github.com/advisories/GHSA-g3hv-75wg-m249) · [Escaping advisory](https://github.com/advisories/GHSA-c859-jr93-m5j4)
- **Implemented fix and retest** — Scoped the override to nodemon and pinned minimatch 11.0.11. This crosses the watcher's declared minimatch major range. Confirmed dependency resolution and the nodemon CLI version on Node 26.12.1. Both full and production-only npm audits returned zero known findings in the final run. File-watch behavior across operating systems was NOT TESTED.

## Phase 2 unresolved risks and requirements at the time of review

- **Resource limits and infrastructure** — The existing register and global rate limiters are per process. OTP IP counters are MongoDB-backed, with fixed windows. Shared deployment quotas, trusted proxy configuration, sender-level mail budgets, multi-instance load and failure behavior, authenticated MongoDB access, privilege separation, query deadlines, and database network exposure need separate deployment validation.
- **Password policy** — The current policy uses 15–128 code points and Argon2id. A compromised-password blocklist and a versioned Unicode normalization strategy remain open. Establish how login will verify legacy hashes before changing normalization. [NIST SP 800-63B-4](https://pages.nist.gov/800-63-4/sp800-63b/authenticators/)
- **Email and enumeration** — Send responses are generic and the source uses the same issuance logic for new and existing account emails. SMTP wait time can reveal delivery or throttling state. Production timing differences, alias-based abuse, real SMTP delivery, and mail-domain controls were NOT TESTED.
- **Legacy accounts and future features** — Existing accounts stay unverified. A secure recovery flow is required before granting them access. Login, cookies, CSRF for authenticated operations, tenant authorization, MFA, OAuth and OIDC have no implementation to validate.
- **Data exposure** — Runtime request logging, APM redaction, backups and incident handling remain deployment requirements. The repository pattern scan found no common private-key or token markers in scanned source files. This was a limited pattern scan and did not inspect secrets, ignored environment files, or all Git history.

## Standards used

Used OWASP ASVS for control selection, the OWASP API Security Top 10 for exposure and resource categories, WSTG for review coverage, CWE for classification, and NIST for password and email verification context. This was a targeted review with partial coverage. [OWASP Top 10](https://owasp.org/www-project-top-ten/) · [ASVS](https://owasp.org/projects/asvs/) · [OWASP API Security](https://owasp.org/www-project-api-security/) · [WSTG](https://owasp.org/projects/web-security-testing-guide/)
