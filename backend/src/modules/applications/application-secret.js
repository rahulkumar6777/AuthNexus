import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import "../../lib/env.js";
import { AccountError } from "../account/account.error.js";

const keyIdPattern = /^[A-Za-z0-9_-]{1,32}$/;
const writeKey = process.env.OAUTH_CLIENT_SECRET_KEY_ID?.trim() ?? "";
const keyring = new Map();

try {
    const input = JSON.parse(process.env.OAUTH_CLIENT_SECRET_KEYS?.trim() || "{}");
    if (!input || typeof input !== "object" || Array.isArray(input)) throw new Error();
    const entries = Object.entries(input);
    if (entries.length > 16) throw new Error();
    for (const [id, hex] of entries) {
        if (!keyIdPattern.test(id) || typeof hex !== "string" || !/^[a-f0-9]{64}$/i.test(hex)) throw new Error();
        keyring.set(id, Buffer.from(hex, "hex"));
    }
    if ((keyring.size || writeKey) && !keyring.has(writeKey)) throw new Error();
} catch {
    throw new Error("Invalid OAuth client secret key configuration");
}

const aad = (application, credentialId) => Buffer.from(JSON.stringify([
    application.organizationId, application.projectId, application.applicationId, application.clientId, credentialId
]));
const unavailable = () => new AccountError(503, "Client credential storage is unavailable.");

export function issueSecret(application, credentialId) {
    const key = keyring.get(writeKey);
    if (!key) throw unavailable();
    const secret = "ids_" + randomBytes(32).toString("base64url");
    const iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", key, iv);
    cipher.setAAD(aad(application, credentialId));
    const ciphertext = Buffer.concat([cipher.update(secret, "utf8"), cipher.final()]);
    return { secret, sealed: { keyId: writeKey, iv, ciphertext, tag: cipher.getAuthTag() } };
}

export function openSecret(application) {
    const { credentialId, sealed } = application.credential;
    try {
        const decipher = createDecipheriv("aes-256-gcm", keyring.get(sealed.keyId), sealed.iv);
        decipher.setAAD(aad(application, credentialId));
        decipher.setAuthTag(sealed.tag);
        return Buffer.concat([decipher.update(sealed.ciphertext), decipher.final()]).toString("utf8");
    } catch {
        throw unavailable();
    }
}
