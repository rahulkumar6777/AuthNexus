import { createPrivateKey } from "node:crypto";
import { readFileSync } from "node:fs";
import { z } from "zod";
import { sessionConfig } from "../../config/session.js";

const seconds = (fallback, min, max) => z.coerce.number().int().min(min).max(max).default(fallback);
const schema = z.object({
    OIDC_KEYS_FILE: z.string().trim().default(""),
    OIDC_ISSUER_URL: z.string().trim().default(""),
    OIDC_CODE_SECONDS: seconds(60, 15, 300),
    OIDC_ACCESS_SECONDS: seconds(600, 60, 1800),
    OIDC_ID_TOKEN_SECONDS: seconds(300, 60, 600),
    OIDC_INTERACTION_SECONDS: seconds(900, 120, 1800),
    OIDC_REFRESH_IDLE_SECONDS: seconds(604800, 300, 2592000),
    OIDC_REFRESH_MAX_SECONDS: seconds(2592000, 300, 7776000)
});

const result = schema.safeParse(process.env);
if (!result.success || result.data.OIDC_REFRESH_IDLE_SECONDS > result.data.OIDC_REFRESH_MAX_SECONDS) {
    throw new Error("Invalid OIDC configuration");
}

const settings = result.data;
const issuer = settings.OIDC_ISSUER_URL || sessionConfig.origin;
if (issuer !== sessionConfig.origin || !/^https?:\/\//.test(issuer)) {
    throw new Error("OIDC issuer must match the canonical frontend origin");
}

const keySchema = z.object({
    activeKid: z.string().min(1).max(80),
    stateKey: z.string().regex(/^[a-f0-9]{64}$/),
    cookieKey: z.string().regex(/^[a-f0-9]{64}$/),
    keys: z.array(z.looseObject({ kid: z.string().min(1).max(80), kty: z.literal("RSA"), alg: z.literal("RS256"), use: z.literal("sig") })).min(1).max(8)
});

function loadKeys(path) {
    if (!path) return null;
    try {
        const keys = keySchema.parse(JSON.parse(readFileSync(path, "utf8")));
        const active = keys.keys.find(key => key.kid === keys.activeKid);
        if (!active || new Set(keys.keys.map(key => key.kid)).size !== keys.keys.length ||
            createPrivateKey({ key: active, format: "jwk" }).asymmetricKeyDetails.modulusLength < 2048) throw new Error();
        const ordered = [active, ...keys.keys.filter(key => key !== active)];
        return { jwks: { keys: ordered }, stateKey: Buffer.from(keys.stateKey, "hex"), cookieKey: keys.cookieKey };
    } catch {
        throw new Error("OIDC key file could not be loaded");
    }
}

export const oidcConfig = {
    issuer,
    keys: loadKeys(settings.OIDC_KEYS_FILE),
    ttl: {
        AuthorizationCode: settings.OIDC_CODE_SECONDS,
        AccessToken: settings.OIDC_ACCESS_SECONDS,
        IdToken: settings.OIDC_ID_TOKEN_SECONDS,
        Interaction: settings.OIDC_INTERACTION_SECONDS,
        Session: 86400,
        Grant: settings.OIDC_REFRESH_MAX_SECONDS
    },
    refreshIdle: settings.OIDC_REFRESH_IDLE_SECONDS,
    refreshMaximum: settings.OIDC_REFRESH_MAX_SECONDS
};
