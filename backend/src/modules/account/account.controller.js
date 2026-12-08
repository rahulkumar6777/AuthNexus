import { accountConfig } from "../../config/account.js";
import { sessionConfig } from "../../config/session.js";
import { legalConfig } from "../../config/legal.js";
import { csrfFor, listSessions, rotateSession } from "../sessions/session.service.js";
import { withinAccountLimit } from "./account-limit.js";
import { AccountError } from "./account.error.js";
import AccountAvatar from "./account-avatar.model.js";
import { removeAvatar, saveAvatar } from "./account-avatar.service.js";
import { changePassword, requestRecovery, resetPassword, verifyRecovery } from "./account-password.service.js";
import { confirmAccountDeletion, confirmEmailChange, securityActivity, serializeAccount, startAccountChallenge, updateAccount, verifyAccountChallenge } from "./account.service.js";

const ok = (res, message, data) => res.json({ success: true, message, ...(data === undefined ? {} : { data }) });
const clear = res => res.clearCookie(sessionConfig.cookieName, sessionConfig.cookieOptions);
const legalFor = ({ legal }) => ({
    termsAcceptedAt: legal?.termsAcceptedAt ?? null,
    termsVersion: legal?.termsVersion ?? null,
    privacyNoticeVersion: legal?.privacyNoticeVersion ?? null,
    privacyNoticeAcknowledgedAt: legal?.privacyNoticeAcknowledgedAt ?? null
});

const requestSignal = res => {
    const controller = new AbortController();
    res.once("close", () => controller.abort());
    return controller.signal;
};

export const requireRecent = (req, res, next) => {
    const time = res.locals.auth.record.authTime?.getTime();
    if (!time || time <= Date.now() - accountConfig.recentMs) {
        return res.status(403).json({ success: false, code: "REAUTH_REQUIRED", message: "Confirm your password to continue." });
    }
    return next();
};

export const forgot = async (req, res) => {
    await requestRecovery(req.validatedBody.email);
    return res.status(202).json({
        success: true, message: "If an eligible account matches this email, we’ll send a verification code.",
        data: { resendIn: accountConfig.cooldownMs / 1000, expiresIn: accountConfig.otpMs / 1000 }
    });
};

export const verifyReset = async (req, res) => {
    const { email, otp } = req.validatedBody;
    const token = await verifyRecovery(email, otp);
    return ok(res, "Email verified", { token, expiresIn: accountConfig.resetMs / 1000 });
};

export const reset = async (req, res) => {
    const { email, token, password } = req.validatedBody;
    await resetPassword(email, token, password, requestSignal(res));
    return ok(clear(res), "Password reset. Sign in with your new password.");
};

export const passwordChange = async (req, res) => {
    const { currentPassword, password } = req.validatedBody;
    await changePassword(res.locals.auth, currentPassword, password, requestSignal(res));
    return ok(clear(res), "Password changed. Sign in again on each device.");
};

export const reauthenticate = async (req, res) => {
    const auth = res.locals.auth;
    if (!await withinAccountLimit("reauth:user", auth.record.userId, 5)) {
        throw new AccountError(429, "Too many password attempts. Please try again later.");
    }
    const rotated = await rotateSession(auth, { password: req.validatedBody.currentPassword, signal: requestSignal(res) });
    if (!rotated) throw new AccountError(401, "Password confirmation failed.");
    const options = { ...sessionConfig.cookieOptions };
    if (rotated.record.rememberMe) options.expires = rotated.record.absoluteExpiresAt;
    res.cookie(sessionConfig.cookieName, rotated.token, options);
    return ok(res, "Password confirmed", { csrfToken: csrfFor(rotated.token), expiresIn: accountConfig.recentMs / 1000 });
};

export const getProfile = (req, res) => ok(res, "Account profile", serializeAccount(res.locals.auth.user));
export const patchProfile = async (req, res) =>
    ok(res, "Profile saved", await updateAccount(res.locals.auth, req.validatedBody));
export const getPreferences = (req, res) => ok(res, "Preferences", serializeAccount(res.locals.auth.user).preferences);
export const patchPreferences = async (req, res) =>
    ok(res, "Preferences saved", (await updateAccount(res.locals.auth, req.validatedBody)).preferences);
export const upload = async (req, res) => ok(res, "Picture saved", { avatar: await saveAvatar(res.locals.auth, req.body) });
export const removePicture = async (req, res) => {
    await removeAvatar(res.locals.auth);
    return ok(res, "Picture removed", { avatar: null });
};
export const getPicture = async (req, res) => {
    if (!/^[a-f0-9-]{36}$/.test(req.params.revision)) throw new AccountError(404, "Picture not found.");
    const picture = await AccountAvatar.findOne({ _id: req.auth.userId, revision: req.params.revision });
    if (!picture) throw new AccountError(404, "Picture not found.");
    return res.type("image/webp").send(picture.image);
};

export const startEmail = async (req, res) => {
    await startAccountChallenge(res.locals.auth, "email", req.validatedBody.email);
    return ok(res, "If a code can be sent, check your current email.", { resendIn: accountConfig.cooldownMs / 1000 });
};
export const verifyCurrentEmail = async (req, res) => {
    await verifyAccountChallenge(res.locals.auth, "email", req.validatedBody.otp, "current");
    return ok(res, "Current email verified. Check the new address for its code.");
};
export const verifyNewEmail = async (req, res) =>
    ok(res, "New email verified", {
        token: await verifyAccountChallenge(res.locals.auth, "email", req.validatedBody.otp, "new")
    });
export const changeEmail = async (req, res) => {
    await confirmEmailChange(res.locals.auth, req.validatedBody.token);
    return ok(clear(res), "Email changed. Sign in with your new address.");
};

export const getActivity = async (req, res) => {
    const { after } = req.query;
    if (after !== undefined && (typeof after !== "string" || !/^[a-f0-9-]{36,64}$/.test(after))) {
        throw new AccountError(400, "Invalid activity page.");
    }
    return ok(res, "Security activity", await securityActivity(req.auth.userId, after));
};

export const getPrivacy = (req, res) => ok(res, "Privacy details", {
    ...legalConfig, accepted: legalFor(res.locals.auth.user)
});
export const exportData = async (req, res) => {
    const { user, record } = res.locals.auth;
    const profile = serializeAccount(user);
    return res.attachment("identra-account.json").json({
        generatedAt: new Date(),
        profile: {
            userId: profile.userId, name: profile.name, givenName: profile.givenName, familyName: profile.familyName,
            username: profile.username, email: profile.email, emailVerified: profile.emailVerified,
            phoneNumber: profile.phoneNumber, phoneVerified: profile.phoneVerified, country: profile.country,
            birthDate: profile.birthDate, createdAt: profile.createdAt, preferences: profile.preferences
        },
        legal: legalFor(user),
        activeSessions: (await listSessions(record)).map(item => ({
            browser: item.browser, operatingSystem: item.operatingSystem, deviceCategory: item.deviceCategory,
            lastActiveAt: item.lastActiveAt, expiresAt: item.expiresAt
        }))
    });
};
export const startDeletion = async (req, res) => {
    await startAccountChallenge(res.locals.auth, "delete");
    return ok(res, "If a code can be sent, check your verified email.", { resendIn: accountConfig.cooldownMs / 1000 });
};
export const verifyDeletion = async (req, res) =>
    ok(res, "Deletion verified", {
        token: await verifyAccountChallenge(res.locals.auth, "delete", req.validatedBody.otp, "current")
    });
export const deleteAccount = async (req, res) => {
    await confirmAccountDeletion(res.locals.auth, req.validatedBody.token);
    return ok(clear(res), "Account deleted.");
};
