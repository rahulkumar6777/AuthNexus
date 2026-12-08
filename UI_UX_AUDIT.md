# Identra interface audit

## What changed

| View | Before | After |
| --- | --- | --- |
| `/account/security` | One methods list, a policy status inferred from factor count, and repeated password or email headings | Five sections with separate backend policy, authenticator and passkey information. Rows combine an icon, explanation, live status and navigation. Devices and activity lead to their existing management views. |
| `/account/security/two-step-verification` | No focused policy view | Explains when password sign-in requires a second step, what a verified passkey can do, and why the last method requires a replacement. |
| `/account/security/passkeys` | Enrollment and deletion were mixed into a shared MFA block | Dedicated list with rename, enrollment date, credential class when known, last use, Add passkey and confirmed removal. |
| `/account/security/authenticator` | Setup details appeared beneath the generic list | Focused QR and manual-key workflow with code validation, timeout, cancellation, replacement and removal. The view clears the setup secret when closed or expired. |
| `/account/security/recovery-codes` | Only the remaining count and regeneration action were shown | Generated status, unused count, available issuance date and confirmed regeneration. Copy and download are available on the one-time disclosure. |
| `/account/security/password` and `/account/security/email` | Inline editors after the methods list | Focused pages for password and verified sign-in/recovery email with the existing step-up controls. |
| `/account/connections` and `/account/connections/:id` | Permissions and revocation were flattened into the listing | App details show publisher, grant date, environment, permissions, legal links and confirmed removal. Bulk removal remains on the list. |
| `/oidc/interaction/:uid` | Generic browser title and unlabeled account block | Context-specific chooser, consent and error titles, an explicit selected account label, and plain-language consent. Publisher names come from workspace configuration. Identra has no publisher-verification program. |
| Application → Integration | Endpoints were inline on Overview and discovery failures silently disappeared | Dedicated Integration tab with registered callbacks, scopes, client authentication, PKCE example parameters, endpoint copies and retryable discovery. |
| Account, sign-in, recovery and Console | The signup title often remained visible after navigation | Screen-specific titles. The sidebar remains selected on nested account routes. Connections and Privacy have distinct icons. |

## Visual inspection

The original and revised security overview were captured at 1920, 1440, 1024, 768, 390 and 320 CSS pixels in Chromium. Reviewed renders included the 1440-pixel light overview and 320-pixel dark overview. The narrow layout places each status beneath its description. The wide layout keeps statuses aligned on the existing account grid. The old page title and factor-count status were reproduced with a fixture that deliberately separated stored enrollment from the policy flag. The revised screenshots used real fixture enrollment.

Browser review covered sign-in, MFA challenge, passkey sign-in, account switching, consent, an OAuth error, account recovery, factor management, grant details and the Developer Console path through workspace, project, client and Integration. Integration endpoint buttons were compacted after the desktop image review. Screenshots were temporary and excluded one-time secret displays. [Security test report](SECURITY_TEST_REPORT.md)

Keyboard verification opened a security page with Enter and inspected the active sidebar state. Automated accessibility checks covered the wide light and smallest dark overview. Browser testing used Chromium with emulated viewport sizes. Physical mobile browsers, screen readers, hardware keys and every screen/theme/width combination remain outside the verification boundary.
