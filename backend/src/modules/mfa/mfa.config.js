import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { sessionConfig } from "../../config/session.js";

const origin = new URL(sessionConfig.origin);
const rpID = process.env.WEBAUTHN_RP_ID?.trim() || origin.hostname;
const keyValue = process.env.MFA_ENCRYPTION_KEY?.trim();
if (keyValue && !/^[a-f0-9]{64}$/i.test(keyValue)) throw new Error("Invalid MFA_ENCRYPTION_KEY");
if ((keyValue || process.env.WEBAUTHN_RP_ID) &&
    (rpID !== origin.hostname || (origin.protocol !== "https:" && !["localhost", "127.0.0.1"].includes(rpID)))) {
    throw new Error("WebAuthn requires the exact frontend hostname and a secure origin");
}
const key = keyValue && Buffer.from(keyValue, "hex");
if (key && key.equals(sessionConfig.secret)) throw new Error("MFA requires a dedicated encryption key");

export const mfaConfig = {
    enabled: Boolean(key), origin: origin.origin, rpID, challengeMs: 5 * 60000,
    cookieName: sessionConfig.production ? "__Host-identra-mfa" : "identra-mfa",
    cookieOptions: { ...sessionConfig.cookieOptions, sameSite: "strict" }
};

export function sealSecret(secret, subject) {
    const iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", key, iv);
    cipher.setAAD(Buffer.from(subject));
    const data = Buffer.concat([cipher.update(secret, "utf8"), cipher.final()]);
    return Buffer.concat([iv, cipher.getAuthTag(), data]).toString("base64url");
}

export function openSecret(value, subject) {
    const data = Buffer.from(value, "base64url");
    const decipher = createDecipheriv("aes-256-gcm", key, data.subarray(0, 12));
    decipher.setAAD(Buffer.from(subject));
    decipher.setAuthTag(data.subarray(12, 28));
    return Buffer.concat([decipher.update(data.subarray(28)), decipher.final()]).toString("utf8");
}
