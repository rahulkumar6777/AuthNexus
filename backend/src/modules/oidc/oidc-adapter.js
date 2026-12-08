import { AsyncLocalStorage } from "node:async_hooks";
import { createCipheriv, createDecipheriv, createHmac, randomBytes } from "node:crypto";
import { errors } from "oidc-provider";
import { resolveClientConfiguration } from "../applications/client-configuration.js";
import { eligibleAccount, versionQuery } from "../sessions/session.service.js";
import User from "../users/user.model.js";
import OidcRecord from "./oidc.model.js";
import { oidcConfig } from "./oidc.config.js";

export const oidcContext = new AsyncLocalStorage();
const artifacts = new Set(["AuthorizationCode", "AccessToken", "RefreshToken"]);
const browser = new Set(["Session", "Interaction"]);
const modelNames = new Set([...artifacts, ...browser, "Grant", "Client", "ReplayDetection"]);

const hash = (kind, value) => createHmac("sha256", oidcConfig.keys.stateKey).update(JSON.stringify([kind, value])).digest("hex");
const expires = () => ({ $gt: new Date() });
const activeGrant = _id => ({ _id, kind: "Grant", expiresAt: expires(), revokedAt: null });
const invalid = () => new errors.InvalidGrant("Authorization has expired or been revoked.");

function encode(key, value) {
    const iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", oidcConfig.keys.stateKey, iv);
    cipher.setAAD(Buffer.from(key));
    const bytes = Buffer.concat([cipher.update(JSON.stringify(value), "utf8"), cipher.final()]);
    return Buffer.concat([iv, cipher.getAuthTag(), bytes]).toString("base64url");
}

function decode(key, sealed) {
    const bytes = Buffer.from(sealed, "base64url");
    const cipher = createDecipheriv("aes-256-gcm", oidcConfig.keys.stateKey, bytes.subarray(0, 12));
    cipher.setAAD(Buffer.from(key));
    cipher.setAuthTag(bytes.subarray(12, 28));
    return JSON.parse(Buffer.concat([cipher.update(bytes.subarray(28)), cipher.final()]).toString("utf8"));
}

export function authorityFor(client, auth) {
    return {
        version: client.configurationVersion, organizationEpoch: client.organizationEpoch,
        projectEpoch: client.projectEpoch, sessionVersion: auth.record.sessionVersion
    };
}

export async function usableGrant(record) {
    if (!record || record.revokedAt) return false;
    const client = await resolveClientConfiguration(record.clientId, { secrets: false });
    if (!client || client.applicationType === "machine" || client.configurationVersion !== record.version ||
        client.organizationEpoch !== record.organizationEpoch || client.projectEpoch !== record.projectEpoch) return false;
    const user = await User.exists({ oidcSubject: record.accountId, ...eligibleAccount, ...versionQuery(record.sessionVersion) });
    return Boolean(user);
}

export function grantPayload(record) {
    return decode(record._id, record.sealed);
}

export async function findAuthorizedGrant(provider, accountId, clientId) {
    if (!accountId || !clientId) return undefined;
    const matches = OidcRecord.find({ kind: "Grant", accountId, clientId, revokedAt: null, expiresAt: expires() })
        .sort({ createdAt: -1 }).lean().cursor();
    for await (const row of matches) {
        if (await usableGrant(row)) return provider.Grant.find(grantPayload(row).jti);
    }
    return undefined;
}

async function retireGrant(grantHash) {
    if (!grantHash) return;
    await OidcRecord.updateOne(activeGrant(grantHash), { $set: { revokedAt: new Date() } });
    await OidcRecord.deleteMany({ grantHash });
}

export async function claimInteraction(id) {
    const item = await OidcRecord.findOneAndUpdate({
        _id: hash("Interaction", id), expiresAt: expires(), submittedAt: null, consumedAt: null
    }, { $set: { submittedAt: new Date() } });
    return Boolean(item);
}

export function interactionState(id) {
    return OidcRecord.findOne({ _id: hash("Interaction", id), expiresAt: expires(), consumedAt: null })
        .select("createdAt submittedAt").lean();
}

export class MongoOidcAdapter {
    constructor(kind) {
        if (!modelNames.has(kind)) throw new Error("Unsupported OIDC storage model");
        this.kind = kind;
    }

    async upsert(id, payload, lifetime) {
        const _id = hash(this.kind, id);
        const context = oidcContext.getStore();
        const grantHash = payload.grantId ? hash("Grant", payload.grantId) : undefined;
        if (artifacts.has(this.kind) && (!grantHash || !await usableGrant(await OidcRecord.findOne(activeGrant(grantHash)).lean()))) {
            throw invalid();
        }
        const value = { kind: this.kind, sealed: encode(_id, payload), expiresAt: new Date((payload.exp || Date.now() / 1000 + lifetime) * 1000) };
        if (grantHash) value.grantHash = grantHash;
        if (payload.uid) value.uidHash = hash("uid", payload.uid);
        const accountId = payload.accountId ?? payload.result?.login?.accountId;
        if (accountId) value.accountId = accountId;
        if (payload.clientId) value.clientId = payload.clientId;
        if (this.kind === "Session" && payload.accountId) {
            if (context?.subject !== payload.accountId || !context.auth) throw new errors.SessionNotFound();
            value.browserSessionId = context.auth.record.sessionId;
        }
        if (this.kind === "Grant") {
            if (!context?.grantAuthority) throw invalid();
            Object.assign(value, context.grantAuthority);
        }
        try {
            await OidcRecord.updateOne({ _id, revokedAt: null, consumedAt: null },
                { $set: value, $setOnInsert: { createdAt: new Date() } }, { upsert: true });
        } catch (error) {
            if (error.code !== 11000) throw error;
            throw invalid();
        }
    }

    async find(id) {
        if (this.kind === "Client") {
            const client = await resolveClientConfiguration(id);
            if (!client || client.applicationType === "machine") return undefined;
            return {
                ...client.metadata, scope: client.allowedScopes.join(" "),
                identra_origins: client.allowedOrigins, require_auth_time: true
            };
        }
        const item = await OidcRecord.findOne({ _id: hash(this.kind, id), expiresAt: expires(), revokedAt: null }).lean();
        if (!item || (this.kind === "Interaction" && item.consumedAt)) return undefined;
        if (this.kind === "Grant" && !await usableGrant(item)) return undefined;
        if (artifacts.has(this.kind) && (!item.grantHash ||
            !await usableGrant(await OidcRecord.findOne(activeGrant(item.grantHash)).lean()))) return undefined;
        if (this.kind === "Session" && item.accountId) {
            const context = oidcContext.getStore();
            if (context?.subject !== item.accountId ||
                (!context.resume && item.browserSessionId !== context.auth?.record.sessionId)) return undefined;
        }
        return this.payload(item);
    }

    async findByUid(uid) {
        const item = await OidcRecord.findOne({ kind: this.kind, uidHash: hash("uid", uid), expiresAt: expires(), revokedAt: null }).lean();
        return item ? this.payload(item) : undefined;
    }

    async findByUserCode() {
        return undefined;
    }

    payload(item) {
        const decoded = decode(item._id, item.sealed);
        if (item.consumedAt) decoded.consumed = Math.floor(item.consumedAt.getTime() / 1000);
        return decoded;
    }

    async consume(id) {
        const _id = hash(this.kind, id);
        const item = await OidcRecord.findOneAndUpdate({ _id, expiresAt: expires(), consumedAt: null, revokedAt: null },
            { $set: { consumedAt: new Date() } }, { returnDocument: "after", lean: true });
        if (item) return;
        if (this.kind === "RefreshToken") {
            const replayed = await OidcRecord.findOne({ _id, expiresAt: expires(), consumedAt: { $type: "date" } }).lean();
            await retireGrant(replayed?.grantHash);
        }
        throw invalid();
    }

    async destroy(id) {
        const _id = hash(this.kind, id);
        if (this.kind === "Grant") return retireGrant(_id);
        if (this.kind === "Interaction") {
            const result = await OidcRecord.updateOne({ _id, expiresAt: expires(), consumedAt: null, submittedAt: { $type: "date" } },
                { $set: { consumedAt: new Date() } });
            if (!result.modifiedCount) throw new errors.SessionNotFound();
            return;
        }
        await OidcRecord.deleteOne({ _id });
    }

    async revokeByGrantId(id) {
        await OidcRecord.deleteMany({ kind: this.kind, grantHash: hash("Grant", id) });
    }
}
