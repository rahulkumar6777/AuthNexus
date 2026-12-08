# Central sign-in and logout

The Identra management session represents a single authenticated account per current browser. The provider session binds to the current account and central session. A second relying application can use that authentication, with its own authorization request, independent grant and tokens. Identra cookies stay on the issuer. Each application manages its own local authenticated session.

The interaction screen shows the current authenticated account and offers **Use another account**. This consumes the old interaction and restarts the validated authorization request with fresh login, keeping the relying party state, nonce, redirect and PKCE challenge. Only an authenticated account is displayed. An optional email-shaped `login_hint` can prefill the login form and remains editable. Explicit `prompt=login`, `prompt=none`, `prompt=consent` and `max_age` use provider policy and the central `authTime`. Simultaneous active-account selection and `prompt=select_account` are outside this implementation.

| Action | Effect |
| --- | --- |
| Relying party local sign-out | Ends that application's browser session. |
| Identra sign-out | Ends the current central session and future provider session reuse for that browser. |
| Sign out every Identra device | Advances the account generation and invalidates central sessions and grants issued against the older generation. |
| Remove application access | Revokes the application's grants and associated opaque tokens. The relying party handles data and local sessions already established. |
| RP-Initiated Logout | Discovery advertises `/oauth/logout`. The provider verifies an ID Token hint or registered client and matches the post-logout redirect URI. Confirmation ends the matching provider and central browser sessions. The application handles its local logout. |

The Identra app revalidates on focus, back/forward cache restoration and periodic checks. Its own cookie mutations notify other Identra tabs. A provider logout initiated elsewhere is visible on revalidation. Independent relying-party sessions can continue until the relying party ends them. Front-channel and back-channel single logout are disabled. [RP-Initiated Logout](https://openid.net/specs/openid-connect-rpinitiated-1_0.html)
