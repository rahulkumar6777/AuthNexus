import { randomBytes } from "node:crypto";
import User from "../users/user.model.js";
import { hashPassword, verifyPassword, needsPasswordRehash } from "../../utils/password.js";
import { runPasswordWork } from "../../utils/password-work.js";
import { authTransaction, createSession, describeDevice, eligibleAccount, versionQuery } from "../sessions/session.service.js";
import { admitLogin, recordFailure, resetFailures } from "./login-throttle.service.js";
import SecurityEvent from "../security/security-event.model.js";
import { recordSampledEvent, recordSecurityEvent } from "../security/security-event.service.js";
import { beginPasswordMfa } from "../mfa/mfa.service.js";

let dummyHash;
export const initializeLogin = () => {
    dummyHash ??= runPasswordWork(() => hashPassword(randomBytes(32).toString("hex")));
    return dummyHash;
};

export const loginUser = async ({ email, password, rememberMe }, { ip, agent, previousToken, signal }) => {
    const admission = await admitLogin(email, ip);
    if (!admission.account) {
        await recordSampledEvent("login_throttled", ip);
        return { retryAfter: admission.retryAfter };
    }

    const account = admission.account;
    const dummy = await initializeLogin();
    const user = await User.findOne({ email }).select("+passwordHash +sessionVersion").lean();
    const verified = await runPasswordWork(async () => {
        if (!user?.passwordHash) {
            await verifyPassword(dummy, password);
            return false;
        }
        try {
            return await verifyPassword(user.passwordHash, password);
        } catch {
            await verifyPassword(dummy, password);
            return false;
        }
    }, signal);
    if (signal?.aborted) return {};

    if (!verified || !user || user.status !== "active" || !user.emailVerified || user.deletedAt || user.suspendedAt) {
        const failed = await recordFailure(account);
        if (failed) {
            await User.updateOne({ _id: user?._id ?? null, passwordHash: user?.passwordHash ?? dummy,
                lastLoginAt: user?.lastLoginAt ?? null
            }, {
                $inc: { failedLoginAttempts: 1 },
                $set: { lastFailedLoginAt: new Date(), lockUntil: failed.nextAttemptAt ?? null }
            });
        }
        await recordSampledEvent(failed?.failures === 5 ? "login_lockout" : "login_failed", account._id,
            user ? { userId: user.userId } : {});
        return {};
    }

    const updatedHash = needsPasswordRehash(user.passwordHash)
        ? await runPasswordWork(() => hashPassword(password), signal) : null;
    if (signal?.aborted) return {};

    const authTime = new Date();
    const device = describeDevice(agent);
    const deviceKey = Object.values(device).join("|");
    return authTransaction(async session => {
        const current = await User.findOneAndUpdate(
            { _id: user._id, passwordHash: user.passwordHash, ...eligibleAccount, ...versionQuery(user.sessionVersion ?? 0) },
            {
                $set: { failedLoginAttempts: 0, lastFailedLoginAt: null, lockUntil: null,
                    ...(updatedHash ? { passwordHash: updatedHash } : {}) },
                $inc: { authRevision: 1 }
            },
            { session, returnDocument: "after" }
        ).select("+sessionVersion");
        if (!current) return {};
        await resetFailures(account, session);
        if (current.mfaEnabled) {
            return { pending: await beginPasswordMfa(current, rememberMe, account.failures >= 5, session) };
        }
        if (!current.lastLoginAt || current.lastLoginAt < authTime) {
            current.lastLoginAt = authTime;
            await current.save({ session });
        }

        const seen = await SecurityEvent.exists({
            userId: user.userId, type: "login_succeeded", device: deviceKey, expiresAt: { $gt: authTime }
        }).session(session);
        const auth = await createSession({ user: current, previousToken, rememberMe, device, authTime, session });
        await recordSecurityEvent("login_succeeded", { userId: current.userId, sessionId: auth.record.sessionId, device: deviceKey }, session);
        return { ...auth, user: current, unfamiliarDevice: !seen, suspicious: account.failures >= 5 };
    });
};
