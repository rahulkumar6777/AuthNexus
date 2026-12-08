import { createHash, randomUUID, timingSafeEqual } from "node:crypto";
import { sessionConfig } from "../../config/session.js";
import { generateToken } from "../../utils/token.js";
import { verifyPassword } from "../../utils/password.js";
import { runPasswordWork } from "../../utils/password-work.js";
import User from "../users/user.model.js";
import { authDigest } from "../auth/login-throttle.service.js";
import { recordSecurityEvent } from "../security/security-event.service.js";
import AuthSession from "./session.model.js";
import { assuranceFor } from "../mfa/assurance.js";
import { AccountError } from "../account/account.error.js";

export const tokenPattern = /^[A-Za-z0-9_-]{43}$/;
const uuidPattern = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const tokenHash = token => createHash("sha256").update(token).digest("hex");
const getLifetime = remember => remember ? sessionConfig.remember : sessionConfig.normal;

export const activeAt = now => ({
    revokedAt: null,
    idleExpiresAt: { $gt: now },
    absoluteExpiresAt: { $gt: now }
});

export const eligibleAccount = { status: "active", emailVerified: true, deletedAt: null, suspendedAt: null };
export const versionQuery = version => version === 0
    ? { $or: [{ sessionVersion: 0 }, { sessionVersion: { $exists: false } }] }
    : { sessionVersion: version };

export const authTransaction = work => User.db.transaction(work, {
    readPreference: "primary",
    readConcern: { level: "snapshot" },
    writeConcern: { w: "majority" }
});

export const describeDevice = (agent = "") => {
    const ua = agent.slice(0, 512);
    return {
        browser: /Edg(?:e|A|iOS)?\//.test(ua) ? "Edge" : /(?:Chrome|CriOS)\//.test(ua) ? "Chrome"
            : /(?:Firefox|FxiOS)\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : "Unknown browser",
        operatingSystem: /Android/.test(ua) ? "Android" : /iPhone|iPad/.test(ua) ? "iOS"
            : /Windows/.test(ua) ? "Windows" : /Mac OS/.test(ua) ? "macOS" : /Linux/.test(ua) ? "Linux" : "Unknown OS",
        deviceCategory: /iPad|Tablet/.test(ua) ? "Tablet" : /Mobile|iPhone|Android/.test(ua) ? "Mobile"
            : /Windows|Mac OS|Linux/.test(ua) ? "Desktop" : "Unknown device"
    };
};

export const createSession = async ({ user, previousToken, rememberMe, device, authTime, session, amr = ["pwd"] }) => {
    const now = new Date();
    const lifetime = getLifetime(rememberMe);
    const token = generateToken();
    const userId = user.userId;
    const sessionVersion = user.sessionVersion ?? 0;
    const existing = { userId, sessionVersion, ...activeAt(now) };
    let browserSessionKey = randomUUID();

    if (typeof previousToken === "string" && tokenPattern.test(previousToken)) {
        const predecessor = await AuthSession.findOne({
            userId, sessionVersion, tokenHash: tokenHash(previousToken),
            $or: [activeAt(now), { revocationReason: "replaced", revokedAt: { $gt: new Date(now.getTime() - 30000) } }]
        }).select("+browserSessionKey").session(session);
        if (predecessor?.browserSessionKey) {
            browserSessionKey = predecessor.browserSessionKey;
            const replaced = await AuthSession.findOneAndUpdate(
                { ...existing, browserSessionKey },
                { $set: { revokedAt: now, revocationReason: "replaced" } },
                { session }
            );
            if (replaced) await recordSecurityEvent("session_revoked", { userId, sessionId: replaced.sessionId }, session);
        } else {
            const previous = await AuthSession.findOne({ userId: { $ne: userId }, tokenHash: tokenHash(previousToken), ...activeAt(now) }).session(session);
            if (previous) {
                const owner = await lockAccount(previous, session);
                if (owner) {
                    const ended = await AuthSession.updateOne({ _id: previous.id, ...activeAt(now) },
                        { $set: { revokedAt: now, revocationReason: "account_switched" } }, { session });
                    if (ended.modifiedCount) await recordSecurityEvent("session_revoked", { userId: previous.userId, sessionId: previous.sessionId }, session);
                }
            }
        }
    }

    const excess = await AuthSession.find(existing).sort({ lastActiveAt: -1, sessionId: -1 })
        .skip(sessionConfig.maxActive - 1).select("sessionId").session(session).lean();
    if (excess.length) {
        await AuthSession.updateMany({ ...existing, sessionId: { $in: excess.map(item => item.sessionId) } },
            { $set: { revokedAt: now, revocationReason: "session_limit" } }, { session });
        for (const item of excess) {
            await recordSecurityEvent("session_revoked", { userId, sessionId: item.sessionId }, session);
        }
    }

    const absoluteExpiresAt = new Date(now.getTime() + lifetime.absolute);
    const record = await new AuthSession({
        ...device, userId, sessionVersion, browserSessionKey, sessionId: randomUUID(), tokenHash: tokenHash(token),
        authTime, amr, rememberMe, createdAt: now, lastActiveAt: now,
        idleExpiresAt: new Date(now.getTime() + lifetime.idle), absoluteExpiresAt, purgeAt: absoluteExpiresAt
    }).save({ session });
    await recordSecurityEvent("session_created", { userId, sessionId: record.sessionId }, session);
    return { record, token };
};

export const resolveSession = async (token) => {
    if (typeof token !== "string" || !tokenPattern.test(token)) return null;
    const record = await AuthSession.findOne({ tokenHash: tokenHash(token), ...activeAt(new Date()) }).lean();
    if (!record) return null;
    const user = await User.findOne({ userId: record.userId, ...eligibleAccount, ...versionQuery(record.sessionVersion) });
    if (!user || user.passwordChangedAt > record.authTime || (user.mfaEnabled && !record.amr?.includes("mfa")) ||
        Math.min(record.idleExpiresAt, record.absoluteExpiresAt) <= Date.now()) return null;
    return { record, user, token };
};

export const csrfFor = token => authDigest("csrf", token);
export const validCsrf = (token, candidate) =>
    typeof candidate === "string" && /^[a-f0-9]{64}$/.test(candidate)
    && timingSafeEqual(Buffer.from(csrfFor(token), "hex"), Buffer.from(candidate, "hex"));

export const serializeSession = (record, currentId) => ({
    sessionId: record.sessionId,
    current: record.sessionId === currentId,
    browser: record.browser,
    operatingSystem: record.operatingSystem,
    deviceCategory: record.deviceCategory,
    createdAt: record.createdAt,
    authTime: record.authTime,
    amr: record.amr,
    acr: assuranceFor(record.amr),
    lastActiveAt: record.lastActiveAt,
    expiresAt: new Date(Math.min(record.idleExpiresAt, record.absoluteExpiresAt)),
    rememberMe: record.rememberMe
});

export const listSessions = async (record) => {
    const sessions = await AuthSession.find({
        userId: record.userId, sessionVersion: record.sessionVersion, ...activeAt(new Date())
    }).sort({ lastActiveAt: -1, sessionId: -1 }).lean();
    return sessions.map(item => serializeSession(item, record.sessionId));
};

const currentSession = (auth, now) => ({
    userId: auth.record.userId, sessionId: auth.record.sessionId,
    sessionVersion: auth.record.sessionVersion, tokenHash: tokenHash(auth.token), ...activeAt(now)
});

const lockAccount = (record, session, changes = {}, credentialHash) => User.findOneAndUpdate(
    {
        userId: record.userId, ...eligibleAccount,
        $and: [versionQuery(record.sessionVersion), { $or: [
            { passwordChangedAt: { $lte: record.authTime } }, { passwordChangedAt: null }
        ] }],
        ...(credentialHash ? { passwordHash: credentialHash } : {})
    },
    { ...changes, $inc: { authRevision: 1, ...changes.$inc } },
    { session, returnDocument: "after" }
).select("+sessionVersion");

export const lockSessionAccount = async (auth, session, credentialHash) => {
    const user = await lockAccount(auth.record, session, {}, credentialHash);
    if (!user || !await AuthSession.exists(currentSession(auth, new Date())).session(session)) {
        throw Object.assign(new Error("Session expired"), { code: "SESSION_EXPIRED" });
    }
    return user;
};

const touchFields = (record, now) => ({
    lastActiveAt: now,
    idleExpiresAt: new Date(Math.min(record.absoluteExpiresAt, now.getTime() + getLifetime(record.rememberMe).idle))
});

export const revokeSession = async (auth, sessionId, action) => {
    if (!uuidPattern.test(sessionId)) return null;

    return authTransaction(async session => {
        const now = new Date();
        const all = action === "logout_all";
        const others = action === "logout_others";
        const userId = auth.record.userId;
        const user = await lockAccount(auth.record, session, all || others ? { $inc: { sessionVersion: 1 } } : {});
        if (!user) return { expired: true };

        const current = await AuthSession.findOne(currentSession(auth, now)).session(session);
        if (!current) {
            // Abort the transaction if an authenticated request lost its session before taking the account lock.
            throw Object.assign(new Error("Session expired"), { code: "SESSION_EXPIRED" });
        }

        const query = { userId, sessionVersion: auth.record.sessionVersion, ...activeAt(now) };
        if (others) query.sessionId = { $ne: sessionId };
        else if (!all) query.sessionId = sessionId;
        const update = await AuthSession.updateMany(query,
            { $set: { revokedAt: now, revocationReason: action } }, { session });
        if (!update.modifiedCount && !others) return null;

        if (others || (!all && sessionId !== current.sessionId)) {
            await AuthSession.updateOne(currentSession(auth, now), { $set: {
                ...touchFields(current, now), sessionVersion: user.sessionVersion ?? 0
            } }, { session });
        }

        await recordSecurityEvent(action, { userId, sessionId }, session);
        return { user, clearCookie: all || (!others && sessionId === current.sessionId) };
    });
};

// Internal account mutations can call this in the same transaction as the password or status change.
export const invalidateAccountSessions = async (userId, reason, session) => {
    if (!session?.inTransaction()) throw new Error("Account invalidation requires a transaction");

    const update = await User.updateOne({ userId }, { $inc: { sessionVersion: 1, authRevision: 1 } }, { session });
    if (!update.matchedCount) return false;

    await AuthSession.updateMany({ userId, revokedAt: null },
        { $set: { revokedAt: new Date(), revocationReason: reason } }, { session });
    await recordSecurityEvent("account_sessions_invalidated", { userId }, session);
    return true;
};

// Preserve authTime on rotation. Fresh password proof advances it without extending absolute expiry.
export const rotateSession = async (auth, { password, signal, verifyFactor } = {}) => {
    let credentialHash;
    if (password !== undefined) {
        if (typeof password !== "string" || !password.length || password.length > 256 || !password.isWellFormed()) return null;

        const credential = await User.findOne({ userId: auth.record.userId, ...eligibleAccount })
            .select("+passwordHash");
        if (!credential || !await runPasswordWork(() => verifyPassword(credential.passwordHash, password), signal)) return null;
        credentialHash = credential.passwordHash;
    }

    const token = generateToken();
    return authTransaction(async session => {
        const now = new Date();
        const user = await lockAccount(auth.record, session, {}, credentialHash);
        if (!user) return null;

        const query = currentSession(auth, now);
        if (!await AuthSession.exists(query).session(session)) return null;
        if (credentialHash && user.mfaEnabled && !verifyFactor) {
            throw new AccountError(403, "Confirm an authenticator or passkey to continue.");
        }
        const methods = verifyFactor ? await verifyFactor(session) : [];
        const record = await AuthSession.findOneAndUpdate(query, { $set: {
            tokenHash: tokenHash(token),
            ...touchFields(auth.record, now),
            ...(credentialHash || verifyFactor ? { authTime: now, amr: [...(credentialHash ? ["pwd"] : []), ...methods] } : {})
        } }, { session, returnDocument: "after" });
        if (!record) return null;

        await recordSecurityEvent(credentialHash || verifyFactor ? "reauthenticated" : "session_rotated",
            { userId: record.userId, sessionId: record.sessionId }, session);
        return { record, token };
    });
};
