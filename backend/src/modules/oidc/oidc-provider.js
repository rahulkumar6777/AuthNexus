import Provider, { errors, interactionPolicy } from "oidc-provider";
import { sessionConfig } from "../../config/session.js";
import { MongoOidcAdapter, oidcContext } from "./oidc-adapter.js";
import { oidcConfig } from "./oidc.config.js";
import { oidcClaims, oidcFindAccount } from "./oidc-account.js";

export const interactionPrefix = "/oidc/interaction";
export const interactionIdPattern = /^[A-Za-z0-9_-]{16,96}$/;
export const protocolPath = /^\/(?:\.well-known\/(?:openid-configuration|oauth-authorization-server)|oauth\/(?:authorize(?:\/[A-Za-z0-9_-]{16,96})?|token|userinfo|jwks|revoke))$/;

const unsupported = [
    "clientCredentials", "introspection", "rpInitiatedLogout", "registration", "registrationManagement",
    "deviceFlow", "ciba", "requestObjects", "pushedAuthorizationRequests", "clientIdMetadataDocument",
    "resourceIndicators", "claimsParameter", "dPoP", "mTLS", "jwtResponseModes", "webMessageResponseMode"
];

function refreshLifetime(ctx, token) {
    const now = Math.floor(Date.now() / 1000);
    const remaining = (token.iiat || now) + oidcConfig.refreshMaximum - now;
    if (remaining <= 0) throw new errors.InvalidGrant("The refresh grant expired.");
    return Math.min(remaining, oidcConfig.refreshIdle);
}

function policy() {
    const base = interactionPolicy.base();
    base.get("login").checks.add(new interactionPolicy.Check(
        "identra_session", "An active Identra session is required", "login_required", ctx => {
            const { params, client, session } = ctx.oidc;
            const requested = (params.scope || "").split(" ").filter(Boolean);
            const allowed = (client.scope || "").split(" ");
            if (!requested.includes("openid") || requested.some(scope => !allowed.includes(scope))) {
                throw new errors.InvalidScope("The requested scopes are unavailable for this client.");
            }
            const context = oidcContext.getStore();
            return !context?.auth || !context.subject || context.subject !== session.accountId;
        }
    ), 0);
    return base;
}

export function createOidcProvider() {
    if (!oidcConfig.keys) return null;
    const features = Object.fromEntries(unsupported.map(feature => [feature, { enabled: false }]));
    const provider = new Provider(oidcConfig.issuer, {
        adapter: MongoOidcAdapter,
        jwks: oidcConfig.keys.jwks,
        cookies: {
            keys: [oidcConfig.keys.cookieKey],
            names: { session: "identra-oidc", interaction: "identra-oidc-interaction", resume: "identra-oidc-resume" },
            long: { signed: true, sameSite: "lax", httpOnly: true, secure: sessionConfig.production },
            short: { signed: true, sameSite: "lax", httpOnly: true, secure: sessionConfig.production }
        },
        routes: {
            authorization: "/oauth/authorize", token: "/oauth/token", userinfo: "/oauth/userinfo",
            jwks: "/oauth/jwks", revocation: "/oauth/revoke"
        },
        features: {
            ...features,
            devInteractions: { enabled: false },
            revocation: { enabled: true, allowedPolicy: (ctx, client, token) => client.clientId === token.clientId },
            userinfo: { enabled: true }
        },
        interactions: { policy: policy(), url: (ctx, interaction) => `${interactionPrefix}/${interaction.uid}` },
        responseTypes: ["code"],
        clientAuthMethods: ["none", "client_secret_basic"],
        enabledJWA: { idTokenSigningAlgValues: ["RS256"] },
        formats: { bitsOfOpaqueRandomness: 256 },
        extraClientMetadata: { properties: ["identra_origins"], validator: () => {} },
        clientBasedCORS: (ctx, origin, client) => client.identra_origins?.includes(origin) ?? false,
        scopes: Object.keys(oidcClaims),
        claims: oidcClaims,
        findAccount: oidcFindAccount,
        conformIdTokenClaims: true,
        pkce: { required: () => true },
        ttl: { ...oidcConfig.ttl, RefreshToken: refreshLifetime },
        expiresWithSession: () => false,
        rotateRefreshToken: () => true,
        revokeGrantPolicy: () => true,
        renderError(ctx, out) {
            const expired = out.error === "invalid_request" && ctx.path.startsWith("/oauth/authorize/");
            ctx.type = "html";
            ctx.body = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Identra authorization</title></head><body style="margin:0;background:#f5f7ef;color:#193424;font:16px system-ui"><main style="max-width:34rem;margin:10vh auto;padding:2rem"><strong>Identra</strong><h1>${expired ? "Authorization session expired" : "Authorization could not continue"}</h1><p>Return to the application and start sign-in again.</p></main></body></html>`;
        }
    });
    provider.proxy = sessionConfig.production;
    provider.on("error", () => console.error("[OIDC] Protocol request failed"));
    return provider;
}
