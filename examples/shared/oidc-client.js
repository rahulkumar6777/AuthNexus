import * as oidc from "openid-client";

export async function discover(issuer, clientId, secret) {
    const url = new URL(issuer);
    const local = url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
    if (url.protocol !== "https:" && !local) throw new Error("Use an HTTPS issuer outside local development.");
    const client = await oidc.discovery(url, clientId, undefined,
        secret ? oidc.ClientSecretBasic(secret) : oidc.None(), local ? { execute: [oidc.allowInsecureRequests] } : undefined);
    oidc.enableNonRepudiationChecks(client);
    return client;
}

export async function authorization(client, redirect) {
    const verifier = oidc.randomPKCECodeVerifier();
    const state = oidc.randomState();
    const nonce = oidc.randomNonce();
    const url = oidc.buildAuthorizationUrl(client, {
        redirect_uri: redirect, scope: "openid profile email", response_type: "code", state, nonce,
        code_challenge_method: "S256", code_challenge: await oidc.calculatePKCECodeChallenge(verifier)
    });
    return { url, verifier, state, nonce };
}

export async function complete(client, callback, intent) {
    const tokens = await oidc.authorizationCodeGrant(client, callback, {
        pkceCodeVerifier: intent.verifier, expectedState: intent.state, expectedNonce: intent.nonce, idTokenExpected: true
    });
    const profile = await oidc.fetchUserInfo(client, tokens.access_token, tokens.claims().sub);
    return { tokens, profile };
}
