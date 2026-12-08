import { Router } from "express";
import { z } from "zod";
import { sessionConfig } from "../../config/session.js";
import { checkCsrf, checkOrigin, requireDatabase, requireSession, sessionCookie } from "../../middleware/session.middleware.js";
import { validate } from "../../middleware/validate.middleware.js";
import { accountLimiter } from "../account/account-limit.js";
import { requireRecent } from "../account/account.controller.js";
import { completeSignIn, checkLoginRequest } from "../auth/login.controller.js";
import { notifySecurityEvent } from "../security/security-event.service.js";
import { mfaConfig } from "./mfa.config.js";
import { cancelEnrollment, cancelMfaLogin, changeFactors, completeEnrollment, finishMfaLogin, listFactors,
    passkeyOptions, renamePasskey, startEnrollment } from "./mfa.service.js";
import { challengeId, credentialResponse, mfaLoginProof, totpCode } from "./mfa.validator.js";

export const mfaAuth = Router();
export const mfaAccount = Router();
const result = (res, data) => res.json({ success: true, data });
const signIn = [checkOrigin, checkLoginRequest, requireDatabase];
const mutation = [checkOrigin, checkCsrf];
const enrollment = [...mutation, requireRecent({ allowRecovery: true })];
const sensitive = [...mutation, requireRecent()];
const cookies = { ...mfaConfig.cookieOptions, maxAge: mfaConfig.challengeMs };

mfaAuth.get("/mfa/config", (req, res) => result(res, { available: mfaConfig.enabled }));

mfaAuth.post("/mfa/passkey/options", ...signIn, accountLimiter("passkey:options", 25),
    validate(z.object({ discoverable: z.boolean(), rememberMe: z.boolean().optional() }).strict()), async (req, res) => {
        const { discoverable, rememberMe } = req.validatedBody;
        const { options, token } = await passkeyOptions(discoverable ? "discoverable" : "password", req.cookies[mfaConfig.cookieName], null, rememberMe);
        if (token) res.cookie(mfaConfig.cookieName, token, cookies);
        return result(res, options);
    });
mfaAuth.post("/mfa/verify", ...signIn, accountLimiter("mfa:verify", 30), validate(mfaLoginProof), async (req, res) => {
    const auth = await finishMfaLogin(req.cookies[mfaConfig.cookieName], req.validatedBody,
        { agent: req.get("user-agent"), previousToken: sessionCookie(req) });
    return completeSignIn(res, auth);
});
mfaAuth.post("/mfa/cancel", ...signIn, accountLimiter("mfa:cancel", 30), async (req, res) => {
    await cancelMfaLogin(req.cookies[mfaConfig.cookieName]);
    return result(res.clearCookie(mfaConfig.cookieName, mfaConfig.cookieOptions), {});
});
mfaAuth.post("/mfa/step-up/options", checkOrigin, requireSession, checkCsrf, accountLimiter("mfa:step-up", 25, 10), async (req, res) =>
    result(res, await passkeyOptions("step-up", null, res.locals.auth)));

mfaAccount.get("/", async (req, res) => result(res, await listFactors(res.locals.auth.user)));

function updated(res, { user, codes }, event) {
    res.clearCookie(sessionConfig.cookieName, sessionConfig.cookieOptions);
    result(res, { signedOut: true, codes });
    void notifySecurityEvent(user, event);
}

mfaAccount.post("/totp/options", ...enrollment, accountLimiter("mfa:totp:options", 20, 8), async (req, res) =>
    result(res, await startEnrollment(res.locals.auth, "totp")));
mfaAccount.post("/totp", ...enrollment, accountLimiter("mfa:totp:enroll", 20, 10),
    validate(z.object({ challengeId, code: totpCode }).strict()), async (req, res) =>
        updated(res, await completeEnrollment(res.locals.auth, "totp", req.validatedBody), "mfa_factor_added"));
mfaAccount.post("/passkeys/options", ...enrollment, accountLimiter("mfa:passkey:options", 20, 8), async (req, res) =>
    result(res, await startEnrollment(res.locals.auth, "passkey")));
mfaAccount.post("/passkeys", ...enrollment, accountLimiter("mfa:passkey:enroll", 20, 8),
    validate(z.object({ challengeId, response: credentialResponse, name: z.string().trim().min(1).max(50) }).strict()), async (req, res) =>
        updated(res, await completeEnrollment(res.locals.auth, "passkey", req.validatedBody), "mfa_factor_added"));
mfaAccount.post("/setup/cancel", ...mutation, accountLimiter("mfa:setup:cancel", 20, 10),
    validate(z.object({ challengeId }).strict()), async (req, res) => {
        await cancelEnrollment(res.locals.auth, req.validatedBody.challengeId);
        return result(res, {});
    });
mfaAccount.patch("/passkeys/:id", ...mutation, accountLimiter("mfa:passkey:rename", 30, 12),
    validate(z.object({ name: z.string().trim().min(1).max(50) }).strict()), async (req, res) =>
        result(res, await renamePasskey(res.locals.auth, req.params.id, req.validatedBody.name)));
mfaAccount.post("/recovery-codes", ...sensitive, accountLimiter("mfa:backup", 10, 4), async (req, res) =>
    updated(res, await changeFactors(res.locals.auth), "mfa_backup_regenerated"));
mfaAccount.delete("/factors/:id", ...sensitive, accountLimiter("mfa:remove", 15, 6), async (req, res) =>
    updated(res, await changeFactors(res.locals.auth, req.params.id), "mfa_factor_removed"));
