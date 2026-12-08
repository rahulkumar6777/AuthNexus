import User from "../users/user.model.js";
import OidcRecord from "../oidc/oidc.model.js";
import { BackupCode, MfaChallenge, MfaFactor } from "../mfa/mfa.model.js";
import { serializeUser } from "../users/user.serializer.js";
import { authTransaction, invalidateAccountSessions, lockSessionAccount } from "../sessions/session.service.js";
import AuthSession from "../sessions/session.model.js";
import { notifySecurityEvent, recordSecurityEvent } from "../security/security-event.service.js";
import SecurityEvent from "../security/security-event.model.js";
import AccountChallenge from "./account-challenge.model.js";
import { deleteAccountAvatar } from "./account-avatar.service.js";
import Verification from "../verification/verification.model.js";
import { challengeId, consumeChallenge, deliverChallenge, invalidChallenge, issueChallenge, readyChallenge, verifyChallenge } from "./account-challenge.service.js";
import { AccountError } from "./account.error.js";
import { withinAccountLimit } from "./account-limit.js";
import { cleanupDeveloperAccount } from "../developer/developer.service.js";

const avatarPath = /^\/api\/v1\/account\/avatar\/[a-f0-9-]{36}$/;
export const serializeAccount = user => ({
    ...serializeUser(user),
    avatar: avatarPath.test(user.avatar ?? "") ? user.avatar : null,
    username: user.username ?? null,
    givenName: user.givenName ?? null,
    familyName: user.familyName ?? null,
    passwordChangedAt: user.passwordChangedAt ?? null
});

export const updateAccount = (auth, data) => authTransaction(async session => {
    const user = await lockSessionAccount(auth, session);
    const set = {};
    const unset = {};
    for (const [key, value] of Object.entries(data)) {
        if (["locale", "timezone", "theme", "securityNotifications"].includes(key)) {
            set[`preferences.${key}`] = value;
        } else if (value === null) {
            unset[key] = "";
        } else {
            set[key] = value;
        }
    }

    if (Object.hasOwn(data, "phoneNumber") && data.phoneNumber !== user.phoneNumber) {
        set.phoneVerified = false;
        set.phoneVerifiedAt = null;
    }

    try {
        const updated = await User.findOneAndUpdate({ userId: user.userId }, { $set: set, $unset: unset },
            { session, runValidators: true, returnDocument: "after" });
        return serializeAccount(updated);
    } catch (error) {
        if (error.code === 11000 && error.keyPattern?.username) throw new AccountError(409, "That username is unavailable.");
        throw error;
    }
});

const accountKey = (auth, purpose) => ({
    _id: challengeId(purpose, auth.record.userId), purpose, userId: auth.record.userId,
    sessionVersion: auth.record.sessionVersion, sessionId: auth.record.sessionId, sourceEmail: auth.user.email
});

export const startAccountChallenge = async (auth, purpose, targetEmail = null) => {
    if (targetEmail === auth.user.email) throw new AccountError(400, "Enter a different email address.");
    const binding = accountKey(auth, purpose);
    const otp = await authTransaction(async session => {
        await lockSessionAccount(auth, session);
        return issueChallenge({ _id: binding._id, purpose }, {
            purpose, userId: binding.userId, sessionVersion: binding.sessionVersion,
            sessionId: binding.sessionId, sourceEmail: binding.sourceEmail, targetEmail
        }, session);
    });
    if (otp) deliverChallenge(auth.user.email, otp, purpose);
};

export const verifyAccountChallenge = async (auth, purpose, otp, stage) => {
    const next = purpose === "email" && stage === "current" ? "new" : "ready";
    const proof = await verifyChallenge({ ...accountKey(auth, purpose), stage }, otp, next);
    if (!proof) throw invalidChallenge();

    if (proof.nextOtp && await withinAccountLimit("email:target", proof.record.targetEmail, 5, 3600000)) {
        deliverChallenge(proof.record.targetEmail, proof.nextOtp, "email");
    }
    return proof.token;
};

export async function confirmEmailChange(auth, token) {
    let result;
    try {
        result = await authTransaction(async session => {
            const user = await lockSessionAccount(auth, session);
            const proof = await readyChallenge(accountKey(auth, "email"), token, session);
            if (!proof || !proof.targetEmail || !(await consumeChallenge(proof, session)).deletedCount) throw invalidChallenge();

            await User.updateOne({ userId: user.userId }, { $set: {
                email: proof.targetEmail, emailVerified: true, emailVerifiedAt: new Date()
            } }, { session });
            await invalidateAccountSessions(user.userId, "email_changed", session);
            await AccountChallenge.deleteMany({ userId: user.userId }, { session });
            await Verification.deleteMany({ _id: { $in: [user.email, proof.targetEmail] }, purpose: "signup" }, { session });
            await recordSecurityEvent("email_changed", { userId: user.userId }, session);
            return { old: user.toObject(), next: { userId: user.userId, email: proof.targetEmail } };
        });
    } catch (error) {
        if (error.code === 11000 && error.keyPattern?.email) throw new AccountError(409, "This email address is unavailable.");
        throw error;
    }

    void notifySecurityEvent(result.old, "email_changed_old");
    void notifySecurityEvent(result.next, "email_changed_new");
}

export async function confirmAccountDeletion(auth, token) {
    const deleted = await authTransaction(async session => {
        const user = await lockSessionAccount(auth, session);
        const proof = await readyChallenge(accountKey(auth, "delete"), token, session);
        if (!proof || !(await consumeChallenge(proof, session)).deletedCount) throw invalidChallenge();

        await cleanupDeveloperAccount(user, session);
        await AuthSession.deleteMany({ userId: user.userId }, { session });
        await AccountChallenge.deleteMany({ userId: user.userId }, { session });
        await deleteAccountAvatar(user.userId, session);
        await MfaFactor.deleteMany({ userId: user.userId }, { session });
        await MfaChallenge.deleteMany({ userId: user.userId }, { session });
        await BackupCode.deleteMany({ userId: user.userId }, { session });
        const identity = await User.findOne({ userId: user.userId }).select("+oidcSubject").session(session);
        if (identity?.oidcSubject) await OidcRecord.deleteMany({ accountId: identity.oidcSubject }, { session });
        await SecurityEvent.deleteMany({ userId: user.userId }, { session });
        await Verification.deleteOne({ _id: user.email, purpose: "signup" }, { session });
        await User.deleteOne({ userId: user.userId }, { session });
        await recordSecurityEvent("account_deleted", {}, session);
        return user.toObject();
    });

    void notifySecurityEvent(deleted, "account_deleted");
}

export const publicEvents = [
    "login_succeeded", "login_failed", "login_lockout", "session_created", "session_revoked",
    "logout", "logout_all", "logout_others", "session_rotated", "reauthenticated",
    "oauth_sign_in", "oauth_consent_granted", "oauth_consent_updated", "oauth_consent_denied", "oauth_verification_failed",
    "oauth_access_revoked", "oauth_access_revoked_all",
    "mfa_factor_added", "mfa_factor_removed", "mfa_backup_used", "mfa_backup_regenerated", "mfa_passkey_renamed",
    "password_changed", "password_reset", "email_changed", "notice_suspicious_login"
];

export async function securityActivity(userId, cursor) {
    const filter = { userId, type: { $in: publicEvents }, expiresAt: { $gt: new Date() } };
    if (cursor) {
        const anchor = await SecurityEvent.findOne({ ...filter, _id: cursor }).select("createdAt").lean();
        if (!anchor) throw new AccountError(400, "Activity page expired. Refresh to start again.");
        filter.$or = [
            { createdAt: { $lt: anchor.createdAt } },
            { createdAt: anchor.createdAt, _id: { $lt: anchor._id } }
        ];
    }

    const rows = await SecurityEvent.find(filter).sort({ createdAt: -1, _id: -1 }).limit(26).lean();
    const page = rows.slice(0, 25);
    return {
        events: page.map(row => ({ id: row._id, type: row.type, at: row.createdAt, device: row.device ?? null })),
        nextCursor: rows.length > 25 ? page.at(-1)._id : null
    };
}
