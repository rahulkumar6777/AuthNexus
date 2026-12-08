import Provider, { errors, interactionPolicy } from "oidc-provider";
import { sessionConfig } from "../../config/session.js";
import { findAuthorizedGrant, MongoOidcAdapter, oidcContext } from "./oidc-adapter.js";
import { oidcConfig } from "./oidc.config.js";
import { oidcClaims, oidcFindAccount } from "./oidc-account.js";
import { revokeSession } from "../sessions/session.service.js";
import { assurance, assuranceFor, oidcAssuranceSatisfied, requestedAssurance } from "../mfa/assurance.js";
import { mfaConfig } from "../mfa/mfa.config.js";

export const interactionPrefix = "/oidc/interaction";
export const interactionIdPattern = /^[A-Za-z0-9_-]{16,96}$/;
export const protocolPath = /^\/(?:\.well-known\/(?:openid-configuration|oauth-authorization-server)|oauth\/(?:authorize(?:\/[A-Za-z0-9_-]{16,96})?|token|userinfo|jwks|revoke|logout(?:\/(?:confirm|success))?))$/;

const unsupported = [
    "clientCredentials", "introspection", "registration", "registrationManagement", "backchannelLogout",
    "deviceFlow", "ciba", "requestObjects", "pushedAuthorizationRequests", "clientIdMetadataDocument",
    "resourceIndicators", "claimsParameter", "dPoP", "mTLS", "jwtResponseModes", "webMessageResponseMode"
];
const acrValues = [assurance.password, ...(mfaConfig.enabled ? [assurance.mfa, assurance.passkey] : [])];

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
    base.get("login").checks.add(new interactionPolicy.Check(
        "identra_assurance", "Additional authentication is required", "login_required", ctx => {
            const { params, session } = ctx.oidc;
            const requested = requestedAssurance(params.acr_values);
            if (requested.length && !requested.some(value => acrValues.includes(value))) {
                throw new errors.InvalidRequest("The requested authentication assurance is unavailable.");
            }
            const auth = oidcContext.getStore()?.auth;
            return !oidcAssuranceSatisfied(auth, params) || session.acr !== assuranceFor(auth.record.amr) ||
                session.authTime() !== Math.floor(auth.record.authTime.getTime() / 1000);
        }
    ), 1);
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
            jwks: "/oauth/jwks", revocation: "/oauth/revoke", end_session: "/oauth/logout"
        },
        features: {
            ...features,
            devInteractions: { enabled: false },
            revocation: { enabled: true, allowedPolicy: (ctx, client, token) => client.clientId === token.clientId },
            rpInitiatedLogout: {
                enabled: true,
                logoutSource(ctx, form) {
                    ctx.body = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Sign out of Identra</title><link rel="icon" href="/favicon.svg"><body style="margin:0;background:#f5f7ef;color:#193424;font:16px system-ui"><main style="max-width:34rem;margin:10vh auto;padding:2rem"><strong>Identra</strong><h1>Sign out of Identra?</h1><p>This signs out the current browser. Other applications manage their own sessions.</p>${form}<button type="submit" form="op.logoutForm" name="logout" value="yes">Sign out</button> <a href="/account">Cancel</a></main></body></html>`;
                },
                postLogoutSuccessSource(ctx) {
                    ctx.type = "html";
                    ctx.body = '<!doctype html><html lang="en"><meta charset="utf-8"><title>Signed out | Identra</title><main><h1>Signed out of Identra</h1><a href="/login">Sign in again</a></main></html>';
                }
            },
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
        acrValues,
        claims: oidcClaims,
        findAccount: oidcFindAccount,
        async loadExistingGrant(ctx) {
            const supplied = ctx.oidc.result?.consent?.grantId;
            if (supplied) return ctx.oidc.provider.Grant.find(supplied);
            return findAuthorizedGrant(ctx.oidc.provider, ctx.oidc.session.accountId, ctx.oidc.client.clientId);
        },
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
    provider.on("end_session.success", ctx => {
        if (ctx.oidc.params.logout && ctx.oidc.session.accountId) ctx.state.identraLogout = ctx.oidc.session.accountId;
    });
    provider.use(async (ctx, next) => {
        await next();
        const context = oidcContext.getStore();
        if (!ctx.state.identraLogout || context?.subject !== ctx.state.identraLogout || !context.auth) return;
        try {
            await revokeSession(context.auth, context.auth.record.sessionId, "logout");
            ctx.cookies.set(sessionConfig.cookieName, null, { ...sessionConfig.cookieOptions, signed: false });
        } catch {
            ctx.remove("Location");
            ctx.status = 503;
            ctx.body = { error: "temporarily_unavailable" };
        }
    });
    provider.on("error", () => console.error("[OIDC] Protocol request failed"));
    return provider;
}
