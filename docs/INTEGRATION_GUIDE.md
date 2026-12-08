# Sign in with Identra

1. Start MongoDB, Redis, the backend and the frontend. Set the canonical issuer and mount an OIDC key file as described in [Signing key management](SIGNING_KEY_MANAGEMENT.md).
2. In the Developer Console, create an application in a project. Register the exact redirect URI, allow `openid`, `profile` and `email` for the examples, then enable it. A web app needs a confidential client secret stored on its server. A SPA needs its exact web origin.
3. Use discovery at `{issuer}/.well-known/openid-configuration`. Use a maintained relying-party library and set the expected issuer, PKCE S256, state and nonce. Validate the ID Token audience and signature, check the UserInfo subject and put provider access tokens only in appropriate application-side storage.

## Run the examples

From `examples`, run `npm ci`. The [confidential web example](../examples/confidential-web-app/server.js) and [public SPA example](../examples/public-spa/main.js) both use `openid-client`.

| Example command | Console registration | Required environment |
| --- | --- | --- |
| `npm run web` | Development web client. Redirect `http://localhost:4100/callback`. | `IDENTRA_CLIENT_ID`, `IDENTRA_CLIENT_SECRET`, optionally `IDENTRA_ISSUER` |
| `npm run spa` | Development SPA. Redirect `http://localhost:4200/callback`, allowed origin `http://localhost:4200`. | `VITE_IDENTRA_CLIENT_ID`, optionally `VITE_IDENTRA_ISSUER` |

Examples default to the Identra issuer `http://localhost:5173`. The web example keeps tokens in a bounded in-memory server session and uses an HttpOnly cookie. The SPA keeps PKCE and tokens in memory and uses a same-origin, state-scoped channel for its popup callback. Both demos implement local sign-out. Use separate application registrations and synthetic accounts for development.

## Sign-in button

Use **Sign in with Identra** or **Continue with Identra**. Keep the official mark alongside the label, preserve keyboard focus and use the shared [light/dark example styling](../examples/shared/button.css). The button starts the standards-based authorization redirect and keeps credential entry on Identra. Disable duplicate clicks while a request is starting, and provide a clear cancellation or retry path. The examples are integration references for local development. SDK packaging and distribution remain future work.
