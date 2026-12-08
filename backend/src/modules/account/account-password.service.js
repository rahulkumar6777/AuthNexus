import User from "../users/user.model.js";
import { hashPassword, verifyPassword } from "../../utils/password.js";
import { runPasswordWork } from "../../utils/password-work.js";
import { authTransaction, eligibleAccount, invalidateAccountSessions, lockSessionAccount, versionQuery } from "../sessions/session.service.js";
import { notifySecurityEvent, recordSecurityEvent } from "../security/security-event.service.js";
import { accountConfig } from "../../config/account.js";
import AccountChallenge from "./account-challenge.model.js";
import { challengeId, consumeChallenge, deliverChallenge, invalidChallenge, issueChallenge, readyChallenge, verifyChallenge } from "./account-challenge.service.js";
import { withinAccountLimit } from "./account-limit.js";
import { AccountError } from "./account.error.js";
import { screenPassword } from "./password-screening.js";

const recoveryKey = email => ({ _id: challengeId("recovery", email), purpose: "recovery" });
const credential = record => ({ userId: record.userId, email: record.sourceEmail,
    ...eligibleAccount, ...versionQuery(record.sessionVersion) });

export async function requestRecovery(email) {
    if (!await withinAccountLimit("recovery:send", email, 5, 3600000)) return;
    try {
        const result = await authTransaction(async session => {
            const user = await User.findOneAndUpdate({ email, ...eligibleAccount }, { $inc: { authRevision: 1 } },
                { session }).select("userId email +sessionVersion");
            const otp = await issueChallenge(recoveryKey(email), {
                purpose: "recovery", userId: user?.userId ?? null, sourceEmail: user?.email ?? null,
                sessionVersion: user?.sessionVersion ?? 0
            }, session);
            return { email: user?.email, otp };
        });
        if (result.otp) deliverChallenge(result.email, result.otp, "recovery");
    } catch (error) {
        if (error.code !== 11000) throw error;
    }
}

export async function verifyRecovery(email, otp) {
    if (!await withinAccountLimit("recovery:verify", email, accountConfig.attempts, 900000)) throw invalidChallenge();
    const result = await verifyChallenge({ ...recoveryKey(email), stage: "current" }, otp);
    if (!result?.record.userId || !await User.exists(credential(result.record))) throw invalidChallenge();
    return result.token;
}

async function replacePassword(user, passwordHash, event, session) {
    const result = await User.updateOne({ userId: user.userId, ...eligibleAccount }, {
        $set: { passwordHash, passwordChangedAt: new Date(), failedLoginAttempts: 0, lockUntil: null, lastFailedLoginAt: null }
    }, { session });
    if (!result.matchedCount) throw invalidChallenge();
    await invalidateAccountSessions(user.userId, event, session);
    await AccountChallenge.deleteMany({ userId: user.userId }, { session });
    await recordSecurityEvent(event, { userId: user.userId }, session);
}

export async function resetPassword(email, token, password, signal) {
    const proof = await readyChallenge(recoveryKey(email), token);
    if (!proof?.userId || !await User.exists(credential(proof))) throw invalidChallenge();

    await screenPassword(password);
    const hash = await runPasswordWork(() => hashPassword(password), signal);
    if (signal?.aborted) return;

    const user = await authTransaction(async session => {
        const account = await User.findOneAndUpdate(credential(proof), { $inc: { authRevision: 1 } },
            { session, returnDocument: "after" });
        if (!account || !(await consumeChallenge(proof, session)).deletedCount) throw invalidChallenge();

        await replacePassword(account, hash, "password_reset", session);
        return account;
    });

    void notifySecurityEvent(user, "password_reset");
}

export async function changePassword(auth, currentPassword, password, signal) {
    if (!await withinAccountLimit("password:current", auth.record.userId, 5)) {
        throw new AccountError(429, "Too many password attempts. Please try again later.");
    }
    const user = await User.findOne({ userId: auth.record.userId }).select("+passwordHash");
    if (!user || !await runPasswordWork(() => verifyPassword(user.passwordHash, currentPassword), signal)) {
        throw new AccountError(401, "Current password is incorrect.");
    }
    if (currentPassword === password) throw new AccountError(400, "Choose a different password.");

    await screenPassword(password);
    const hash = await runPasswordWork(() => hashPassword(password), signal);
    if (signal?.aborted) return;

    const account = await authTransaction(async session => {
        const current = await lockSessionAccount(auth, session, user.passwordHash);
        await replacePassword(current, hash, "password_changed", session);
        return current;
    });

    void notifySecurityEvent(account, "password_changed");
}
