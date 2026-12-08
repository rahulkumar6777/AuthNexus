import { randomBytes, randomUUID } from "node:crypto";
import { generateSecret, generateURI, verify } from "otplib";
import QRCode from "qrcode";
import { generateAuthenticationOptions, generateRegistrationOptions,
    verifyAuthenticationResponse, verifyRegistrationResponse } from "@simplewebauthn/server";
import User from "../users/user.model.js";
import { generateToken } from "../../utils/token.js";
import { AccountError } from "../account/account.error.js";
import { withinAccountLimit } from "../account/account-limit.js";
import { authDigest } from "../auth/login-throttle.service.js";
import SecurityEvent from "../security/security-event.model.js";
import { recordSecurityEvent } from "../security/security-event.service.js";
import { authTransaction, createSession, describeDevice, eligibleAccount, invalidateAccountSessions,
    lockSessionAccount, tokenPattern, versionQuery } from "../sessions/session.service.js";
import { mfaConfig, openSecret, sealSecret } from "./mfa.config.js";
import { MfaFactor, MfaChallenge, BackupCode } from "./mfa.model.js";

const rejected = () => new AccountError(401, "Verification failed or expired. Try again.");
export const requireMfaConfiguration = () => {
    if (!mfaConfig.enabled) throw new AccountError(503, "Additional authentication is temporarily unavailable.");
};

const digest = token => authDigest("mfa_challenge", token);
const backupDigest = (userId, code) => authDigest("mfa_backup", [userId, code]);
const label = userId => JSON.stringify(["mfa-totp", userId]);
const binds = (auth) => ({ userId: auth.user.userId, sessionId: auth.record.sessionId, sessionVersion: auth.record.sessionVersion });
const active = () => ({ expiresAt: { $gt: new Date() }, attempts: { $lt: 5 } });

async function makeChallenge(purpose, fields = {}, session) {
    requireMfaConfiguration();
    const token = generateToken();
    await new MfaChallenge({ _id: digest(token), purpose, ...fields, expiresAt: new Date(Date.now() + mfaConfig.challengeMs) }).save({ session });
    return token;
}

async function takeAttempt(token, purpose, binding = {}) {
    requireMfaConfiguration();
    if (typeof token !== "string" || !tokenPattern.test(token)) throw rejected();
    const attempt = await MfaChallenge.findOneAndUpdate({ _id: digest(token), purpose, ...binding, ...active() },
        { $inc: { attempts: 1 } }, { returnDocument: "after" }).select("+secret");
    if (!attempt) throw rejected();
    return attempt;
}

async function consume(attempt, session) {
    const result = await MfaChallenge.deleteOne({ _id: attempt.id, expiresAt: { $gt: new Date() },
        challenge: attempt.challenge ?? null }, { session });
    if (result.deletedCount !== 1) throw rejected();
}

export const cancelMfaLogin = token => typeof token === "string" && tokenPattern.test(token)
    ? MfaChallenge.deleteOne({ _id: digest(token), purpose: { $in: ["password", "discoverable"] } }) : undefined;

export async function beginPasswordMfa(user, rememberMe, suspicious, session) {
    const methods = await MfaFactor.distinct("type", { userId: user.userId }).session(session);
    if (await BackupCode.exists({ userId: user.userId, usedAt: null }).session(session)) methods.push("backup");
    if (!methods.length) throw rejected();
    const token = await makeChallenge("password", { userId: user.userId, sessionVersion: user.sessionVersion ?? 0, rememberMe, suspicious }, session);
    return { token, methods };
}

function descriptors(factors) {
    return factors.map(({ credentialId, transports }) => ({ id: credentialId, transports }));
}

export async function passkeyOptions(purpose, token, auth, rememberMe = false) {
    requireMfaConfiguration();
    if (purpose === "discoverable") {
        const options = await generateAuthenticationOptions({ rpID: mfaConfig.rpID, userVerification: "required" });
        return { options, token: await makeChallenge(purpose, { challenge: options.challenge, rememberMe }) };
    }
    const pending = auth ? null : await takeAttempt(token, "password");
    const factors = await MfaFactor.find({ userId: auth?.user.userId ?? pending.userId, type: "passkey" });
    if (!factors.length) throw rejected();
    const options = await generateAuthenticationOptions({ rpID: mfaConfig.rpID,
        userVerification: "required", allowCredentials: descriptors(factors) });
    if (auth) return { options, challengeId: await makeChallenge("step-up", { ...binds(auth), challenge: options.challenge }) };
    const updated = await MfaChallenge.updateOne({ _id: pending.id, expiresAt: { $gt: new Date() } }, { $set: { challenge: options.challenge } });
    if (!updated.matchedCount) throw rejected();
    return { options };
}

async function checkTotp(secret, code, lastStep) {
    if (!/^\d{6}$/.test(code ?? "")) throw rejected();
    const result = await verify({ secret, token: code, epochTolerance: 30, afterTimeStep: lastStep });
    if (!result.valid || !Number.isSafeInteger(result.timeStep)) throw rejected();
    return result.timeStep;
}

async function verifyFactor(userId, proof, attempt, session) {
    const now = new Date();
    if (proof.method === "totp") {
        const factor = await MfaFactor.findOne({ userId, type: "totp" }).select("+secret").session(session);
        if (!factor) throw rejected();
        const step = await checkTotp(openSecret(factor.secret, label(userId)), proof.code, factor.lastStep);
        const used = await MfaFactor.updateOne({ _id: factor.id, lastStep: { $lt: step } },
            { $set: { lastStep: step, lastUsedAt: now } }, { session });
        if (used.modifiedCount !== 1) throw rejected();
        return ["otp", "mfa"];
    }
    if (proof.method === "backup") {
        const code = proof.code?.replaceAll("-", "").toLowerCase();
        if (!/^[0-9a-f]{32}$/.test(code ?? "")) throw rejected();
        const used = await BackupCode.updateOne({ _id: backupDigest(userId, code), userId, usedAt: null }, { $set: { usedAt: now } }, { session });
        if (used.modifiedCount !== 1) throw rejected();
        await recordSecurityEvent("mfa_backup_used", { userId }, session);
        return ["recovery_code", "mfa"];
    }
    const factor = await MfaFactor.findOne({ userId, type: "passkey", credentialId: proof.response?.id }).select("+publicKey").session(session);
    if (!factor || !attempt?.challenge) throw rejected();
    if (attempt.purpose === "discoverable" && proof.response.response?.userHandle !== Buffer.from(userId).toString("base64url")) throw rejected();
    let result;
    try {
        result = await verifyAuthenticationResponse({ response: proof.response, expectedChallenge: attempt.challenge,
            expectedOrigin: mfaConfig.origin, expectedRPID: mfaConfig.rpID, requireUserVerification: true,
            credential: { id: factor.credentialId, publicKey: new Uint8Array(factor.publicKey), counter: factor.counter, transports: factor.transports } });
    } catch {
        throw rejected();
    }
    if (!result.verified) throw rejected();
    const { newCounter, credentialDeviceType } = result.authenticationInfo;
    await MfaFactor.updateOne({ _id: factor.id }, { $set: { counter: newCounter, deviceType: credentialDeviceType, lastUsedAt: now } }, { session });
    return ["webauthn", "mfa"];
}

export async function finishMfaLogin(token, proof, { agent, previousToken }) {
    const purpose = proof.discoverable ? "discoverable" : "password";
    const attempt = await takeAttempt(token, purpose);
    const owner = attempt.userId ?? (await MfaFactor.findOne({ credentialId: proof.response?.id, type: "passkey" }).select("userId"))?.userId;
    const quota = purpose === "password" ? "mfa:login:user" : "mfa:discoverable:user";
    if (!owner || !await withinAccountLimit(quota, owner, 12)) throw rejected();
    const authTime = new Date();
    const device = describeDevice(agent);
    const deviceKey = Object.values(device).join("|");
    return authTransaction(async session => {
        const user = await User.findOneAndUpdate({ userId: owner, ...eligibleAccount, mfaEnabled: true,
            ...(attempt.userId ? versionQuery(attempt.sessionVersion) : {}) },
        { $inc: { authRevision: 1 }, $max: { lastLoginAt: authTime } }, { session, returnDocument: "after" }).select("+sessionVersion");
        if (!user || (purpose === "discoverable" && user.passwordChangedAt >= attempt.expiresAt - mfaConfig.challengeMs)) throw rejected();
        await consume(attempt, session);
        const methods = await verifyFactor(owner, proof, attempt, session);
        const amr = purpose === "password" ? ["pwd", ...methods] : methods;
        const seen = await SecurityEvent.exists({ userId: owner, type: "login_succeeded", device: deviceKey, expiresAt: { $gt: authTime } }).session(session);
        const authenticated = await createSession({ user, amr, previousToken, rememberMe: attempt.rememberMe, device, authTime, session });
        await recordSecurityEvent("login_succeeded", { userId: owner, sessionId: authenticated.record.sessionId, device: deviceKey }, session);
        return { ...authenticated, user, unfamiliarDevice: !seen, suspicious: attempt.suspicious, recovery: proof.method === "backup" };
    });
}

export async function stepUpVerifier(auth, proof) {
    requireMfaConfiguration();
    if (!proof || proof.method === "backup") throw new AccountError(403, "Confirm an authenticator or passkey to continue.");
    const attempt = proof.method === "passkey" ? await takeAttempt(proof.challengeId, "step-up", binds(auth)) : null;
    return async session => {
        if (attempt) await consume(attempt, session);
        return verifyFactor(auth.user.userId, proof, attempt, session);
    };
}

export async function listFactors(user) {
    const { userId } = user;
    const [factors, backups] = await Promise.all([
        MfaFactor.find({ userId }).sort({ createdAt: 1 }).limit(11),
        BackupCode.find({ userId }).select("usedAt generatedAt -_id").limit(8).lean()
    ]);
    return {
        available: mfaConfig.enabled,
        policy: { required: Boolean(user.mfaEnabled) },
        factors: factors.map(item => ({ id: item.id, type: item.type, name: item.name, deviceType: item.deviceType ?? null,
            createdAt: item.enrolledAt ?? item.createdAt, lastUsedAt: item.lastUsedAt ?? null })),
        backupCount: backups.filter(item => !item.usedAt).length,
        recoveryCodes: { generated: backups.length > 0, generatedAt: backups[0]?.generatedAt ?? null }
    };
}

export async function startEnrollment(auth, type) {
    requireMfaConfiguration();
    if (type === "totp") {
        const secret = generateSecret();
        const uri = generateURI({ issuer: "Identra", label: auth.user.email, secret });
        const qr = await QRCode.toBuffer(uri, { type: "png", width: 224 });
        return { challengeId: await makeChallenge("totp", { ...binds(auth), secret: sealSecret(secret, label(auth.user.userId)) }),
            secret, qr: qr.toString("base64"), expiresIn: mfaConfig.challengeMs / 1000 };
    }
    const prior = await MfaFactor.find({ userId: auth.user.userId, type: "passkey" });
    const options = await generateRegistrationOptions({ rpName: "Identra", rpID: mfaConfig.rpID,
        userID: new TextEncoder().encode(auth.user.userId), userName: auth.user.email, userDisplayName: auth.user.name,
        attestationType: "none", excludeCredentials: descriptors(prior), authenticatorSelection: { residentKey: "required", userVerification: "required" } });
    return { options, challengeId: await makeChallenge("passkey", { ...binds(auth), challenge: options.challenge }),
        expiresIn: mfaConfig.challengeMs / 1000 };
}

export const cancelEnrollment = (auth, token) => MfaChallenge.deleteOne({
    ...binds(auth), _id: digest(token), purpose: { $in: ["totp", "passkey"] }
});

async function replaceCodes(userId, session) {
    const codes = Array.from({ length: 8 }, () => randomBytes(16).toString("hex").match(/.{8}/g).join("-"));
    const generatedAt = new Date();
    await BackupCode.deleteMany({ userId }, { session });
    await BackupCode.insertMany(codes.map(code => ({ _id: backupDigest(userId, code.replaceAll("-", "")), userId, generatedAt })), { session });
    return codes;
}

export async function completeEnrollment(auth, type, proof) {
    const attempt = await takeAttempt(proof.challengeId, type, binds(auth));
    const userId = auth.user.userId;
    let changes;
    if (type === "totp") {
        changes = { secret: attempt.secret, lastStep: await checkTotp(openSecret(attempt.secret, label(userId)), proof.code) };
    } else {
        let result;
        try {
            result = await verifyRegistrationResponse({ response: proof.response, expectedChallenge: attempt.challenge,
                expectedOrigin: mfaConfig.origin, expectedRPID: mfaConfig.rpID, requireUserVerification: true });
        } catch {
            throw rejected();
        }
        if (!result.verified) throw rejected();
        const { id, publicKey, counter, transports } = result.registrationInfo.credential;
        changes = { credentialId: id, publicKey: Buffer.from(publicKey), counter, transports,
            deviceType: result.registrationInfo.credentialDeviceType };
    }
    return authTransaction(async session => {
        const user = await lockSessionAccount(auth, session);
        await consume(attempt, session);
        if (type === "passkey" && await MfaFactor.countDocuments({ userId, type }).session(session) >= 10) {
            throw new AccountError(409, "Remove a passkey before adding another.");
        }
        try {
            if (type === "totp") {
                await MfaFactor.updateOne({ userId, type }, { $set: { name: "Authenticator app", lastUsedAt: null, enrolledAt: new Date(), ...changes },
                    $setOnInsert: { _id: randomUUID() } }, { upsert: true, session });
            } else {
                await new MfaFactor({ _id: randomUUID(), userId, type, name: proof.name, ...changes }).save({ session });
            }
        } catch (error) {
            if (error.code === 11000) throw new AccountError(409, "This authentication method is already registered.");
            throw error;
        }
        const codes = user.mfaEnabled ? undefined : await replaceCodes(userId, session);
        await User.updateOne({ userId }, { $set: { mfaEnabled: true } }, { session });
        await invalidateAccountSessions(userId, "mfa_changed", session);
        await recordSecurityEvent("mfa_factor_added", { userId }, session);
        return { user, codes };
    });
}

export function renamePasskey(auth, id, name) {
    return authTransaction(async session => {
        const { userId } = await lockSessionAccount(auth, session);
        const updated = await MfaFactor.updateOne({ _id: id, userId, type: "passkey" }, { $set: { name } }, { session });
        if (!updated.matchedCount) throw new AccountError(404, "Passkey not found.");
        if (updated.modifiedCount) await recordSecurityEvent("mfa_passkey_renamed", { userId }, session);
        return { id, name };
    });
}

export function changeFactors(auth, id) {
    requireMfaConfiguration();
    return authTransaction(async session => {
        const user = await lockSessionAccount(auth, session);
        const userId = user.userId;
        if (!user.mfaEnabled) throw new AccountError(409, "Set up an authentication method first.");
        let codes;
        if (id) {
            if (!await MfaFactor.exists({ _id: id, userId }).session(session)) throw new AccountError(404, "Authentication method not found.");
            const count = await MfaFactor.countDocuments({ userId }).session(session);
            if (count < 2) throw new AccountError(409, "Add another authentication method before removing this one.");
            const removed = await MfaFactor.deleteOne({ _id: id, userId }, { session });
            if (!removed.deletedCount) throw new AccountError(404, "Authentication method not found.");
        } else {
            codes = await replaceCodes(userId, session);
        }
        await invalidateAccountSessions(userId, "mfa_changed", session);
        await recordSecurityEvent(id ? "mfa_factor_removed" : "mfa_backup_regenerated", { userId }, session);
        return { user, codes };
    });
}
