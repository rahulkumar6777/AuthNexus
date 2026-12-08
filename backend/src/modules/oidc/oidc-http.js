import express from "express";
import { ipKeyGenerator } from "express-rate-limit";
import { errors } from "oidc-provider";
import { sessionConfig } from "../../config/session.js";
import { takeQuota } from "../../utils/request-quota.js";
import { csrfFor, resolveSession, validCsrf } from "../sessions/session.service.js";
import { resolveClientConfiguration } from "../applications/client-configuration.js";
import { Application } from "../applications/application.model.js";
import { recordSampledEvent, recordSecurityEvent } from "../security/security-event.service.js";
import { assuranceFor, oidcAssuranceSatisfied } from "../mfa/assurance.js";
import { downloadPictureBytes } from "../account/account-avatar-storage.js";
import { ensureSubject, findSubject } from "./oidc-account.js";
import { authorityFor, claimInteraction, interactionState, oidcContext } from "./oidc-adapter.js";
import { oidcConfig } from "./oidc.config.js";
import { createOidcProvider, interactionIdPattern, interactionPrefix, protocolPath } from "./oidc-provider.js";

const expired = res => res.status(410).json({ message: "This authorization request expired. Return to the application to start again." });
const interactionApi = /^\/oidc\/interaction\/[^/]+\/(?:details|submit|logo)$/;
const interval = 60000;

async function rate(req, res, group) {
    const max = group === "metadata" ? 180 : 90;
    const quota = await takeQuota(`oidc:${group}:ip`, ipKeyGenerator(req.ip), max, interval);
    if (quota.totalHits <= max) return true;
    res.set("Retry-After", String(quota.retryAfter)).status(429).json({ error: "temporarily_unavailable" });
    return false;
}

async function identity(req, resume = false) {
    const auth = await resolveSession(req.cookies?.[sessionConfig.cookieName]);
    return { auth, subject: auth ? await findSubject(auth.user.userId) : undefined, resume };
}

function needsFresh(details, state, context) {
    if (details.prompt.name !== "login") return false;
    if (!oidcAssuranceSatisfied(context.auth, details.params)) return true;
    const authTime = context.auth?.record.authTime.getTime();
    if (!authTime) return true;
    if (details.prompt.reasons.includes("login_prompt") || details.params.max_age === 0 || details.params.max_age === "0") {
        return authTime <= state.createdAt.getTime();
    }
    if (details.params.max_age !== undefined) {
        return Date.now() - authTime > 1000 * Number(details.params.max_age);
    }
    return false;
}

const consentScopes = details => details.params.scope.split(" ").filter(Boolean);
const emailHint = value => typeof value === "string" && value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) ? value : undefined;
const continuationParams = ["client_id", "redirect_uri", "response_type", "response_mode", "scope",
    "state", "nonce", "code_challenge", "code_challenge_method", "max_age", "acr_values"];

export function oidcHttp() {
    const provider = createOidcProvider();
    const router = express.Router();
    if (!provider) return router;
    const callback = provider.callback();
    const interaction = `${interactionPrefix}/:uid`;

    router.use(async (req, res, next) => {
        const protocol = protocolPath.test(req.path);
        if (!protocol && !interactionApi.test(req.path)) return next();
        res.set("Cache-Control", "no-store").set("Referrer-Policy", "no-referrer");
        if (req.get("host")?.toLowerCase() !== sessionConfig.host) {
            return res.status(400).json({ error: "invalid_request" });
        }
        if (!protocol) return next();

        const browserFlow = req.path.startsWith("/oauth/authorize") || req.path.startsWith("/oauth/logout");
        const group = browserFlow ? "authorize" : req.path === "/oauth/token" ? "token" :
            req.path === "/oauth/userinfo" || req.path === "/oauth/revoke" ? "token-read" : "metadata";
        try {
            if (!await rate(req, res, group)) return;
            const context = browserFlow ? await identity(req, req.path.startsWith("/oauth/authorize/")) : {};
            return await oidcContext.run(context, () => callback(req, res));
        } catch {
            if (!res.headersSent) return res.status(503).json({ error: "temporarily_unavailable" });
        }
    });

    const browser = async (req, res, next) => {
        if (!interactionIdPattern.test(req.params.uid)) return expired(res);
        try {
            if (!await rate(req, res, "interaction")) return;
            const context = await identity(req);
            const details = await oidcContext.run(context, () => provider.interactionDetails(req, res));
            if (details.uid !== req.params.uid) return expired(res);
            const state = await interactionState(details.uid);
            if (!state || state.submittedAt) return expired(res);
            const client = await resolveClientConfiguration(details.params.client_id, { secrets: false });
            if (!client || client.applicationType === "machine" ||
                !consentScopes(details).every(scope => client.allowedScopes.includes(scope))) return expired(res);
            if (details.session?.accountId && context.auth && details.session.accountId !== context.subject) return expired(res);
            res.locals.interaction = { details, state, client, context };
            return next();
        } catch (error) {
            if (error instanceof errors.OIDCProviderError) return expired(res);
            return res.status(503).json({ message: "Authorization is temporarily unavailable." });
        }
    };

    router.get(interaction + "/details", browser, (req, res) => {
        const { details, state, client, context } = res.locals.interaction;
        const user = context.auth?.user;
        return res.json({
            prompt: details.prompt.name, fresh: needsFresh(details, state, context),
            strongerAuthentication: Boolean(context.auth && !oidcAssuranceSatisfied(context.auth, details.params)),
            emailHint: !user ? emailHint(details.params.login_hint) : undefined,
            application: {
                name: client.metadata.client_name, organization: client.organizationName,
                privacyPolicy: client.branding.privacyPolicy, termsOfService: client.branding.termsOfService,
                logo: Boolean(client.branding.logoRevision), environment: client.environment
            },
            scopes: consentScopes(details), account: user ? { name: user.name, email: user.email } : null,
            csrfToken: user ? csrfFor(context.auth.token) : null
        });
    });

    router.get(interaction + "/logo", browser, async (req, res) => {
        const { client } = res.locals.interaction;
        const app = await Application.findOne({ applicationId: client.applicationId, logoRevision: client.branding.logoRevision })
            .select("+logo").lean();
        if (!app?.logo) return res.sendStatus(404);
        return res.type("image/webp").send(await downloadPictureBytes(app.logo));
    });

    router.post(interaction + "/submit", express.json({ limit: "2kb" }), browser, async (req, res) => {
        const { details, state, client, context } = res.locals.interaction;
        const action = req.body?.action;
        if (Object.keys(req.body || {}).length !== 1 || !["login", "allow", "deny", "switch"].includes(action)) {
            return res.status(400).json({ message: "Invalid authorization decision." });
        }
        if (req.get("origin") !== oidcConfig.issuer || !context.auth ||
            !validCsrf(context.auth.token, req.get("x-csrf-token"))) {
            if (context.auth) void recordSampledEvent("oauth_verification_failed", context.auth.record.userId,
                { userId: context.auth.record.userId }).catch(() => console.warn("[OIDC] Security event unavailable"));
            return res.status(403).json({ message: "Verify your Identra session and try again." });
        }
        if ((action === "login" && details.prompt.name !== "login") ||
            (["allow", "deny"].includes(action) && details.prompt.name !== "consent") ||
            (action === "login" && needsFresh(details, state, context))) {
            return res.status(409).json({ message: "This request requires a different action." });
        }
        const current = await resolveSession(context.auth.token);
        if (!current || current.record.sessionId !== context.auth.record.sessionId ||
            (["login", "allow"].includes(action) && !oidcAssuranceSatisfied(current, details.params))) {
            return res.status(403).json({ message: "Your Identra session changed. Sign in again to continue." });
        }
        if (!await claimInteraction(details.uid)) return expired(res);
        if (action === "switch") {
            const options = { ...sessionConfig.cookieOptions };
            const cookie = provider.cookieName("session");
            res.clearCookie(cookie, options).clearCookie(`${cookie}.sig`, options);
            const next = new URLSearchParams();
            for (const key of continuationParams) {
                const value = details.params[key];
                if (typeof value === "string") next.set(key, value);
            }
            next.set("prompt", (details.params.prompt ?? "").split(" ").includes("consent") ? "login consent" : "login");
            return res.json({ resume: `/oauth/authorize?${next}` });
        }
        try {
            let event = { login: "oauth_sign_in", allow: "oauth_consent_granted", deny: "oauth_consent_denied" }[action];
            const result = await oidcContext.run(context, async () => {
                if (action === "login") {
                    const accountId = await ensureSubject(context.auth);
                    if (!accountId) throw new errors.SessionNotFound();
                    context.subject = accountId;
                    const { authTime, amr } = current.record;
                    return { login: { accountId, ts: Math.floor(authTime.getTime() / 1000), amr, acr: assuranceFor(amr) } };
                }
                if (!context.subject || context.subject !== details.session?.accountId) throw new errors.SessionNotFound();
                if (action === "deny") return { error: "access_denied", error_description: "The user denied the requested permissions." };
                const previous = details.grantId ? await provider.Grant.find(details.grantId) : null;
                if (previous && (previous.accountId !== context.subject || previous.clientId !== details.params.client_id)) {
                    throw new errors.SessionNotFound();
                }
                const grant = previous ?? new provider.Grant({ accountId: context.subject, clientId: details.params.client_id });
                const requested = consentScopes(details);
                if (previous && requested.some(scope => !previous.getOIDCScope().split(" ").includes(scope))) event = "oauth_consent_updated";
                grant.addOIDCScope(requested.join(" "));
                context.grantAuthority = authorityFor(client, context.auth);
                return { consent: { grantId: await grant.save() } };
            });
            const resume = await oidcContext.run(context, () => provider.interactionResult(req, res, result,
                { mergeWithLastSubmission: action === "allow" }));
            const destination = new URL(resume);
            if (destination.origin !== oidcConfig.issuer || destination.pathname !== `/oauth/authorize/${details.uid}`) return expired(res);
            void recordSecurityEvent(event, { userId: context.auth.record.userId }).catch(() =>
                console.warn("[OIDC] Security event unavailable"));
            return res.json({ resume: destination.pathname });
        } catch (error) {
            if (error instanceof errors.OIDCProviderError) return expired(res);
            return res.status(503).json({ message: "Authorization could not be saved. Start again from the application." });
        }
    });
    return router;
}
