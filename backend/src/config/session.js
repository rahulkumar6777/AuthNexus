import { BlockList, isIP } from "node:net";
import { createHmac } from "node:crypto";
import { z } from "zod";
import { env } from "../lib/env.js";

const minutes = (fallback, limit) => z.coerce.number().int().min(1).max(limit).default(fallback);
const schema = z.object({
    SESSION_IDLE_MINUTES: minutes(30, 43200),
    SESSION_ABSOLUTE_MINUTES: minutes(720, 43200),
    REMEMBER_IDLE_MINUTES: minutes(10080, 43200),
    REMEMBER_ABSOLUTE_MINUTES: minutes(43200, 43200),
    SESSION_MAX_ACTIVE: z.coerce.number().int().min(1).max(50).default(10),
    AUTH_HMAC_SECRET: z.preprocess(value => value === "" ? undefined : value,
        z.string().regex(/^[a-f0-9]{64}$/i).optional()),
    TRUSTED_PROXY_CIDRS: z.string().default("")
}).refine(values =>
    values.SESSION_IDLE_MINUTES <= values.SESSION_ABSOLUTE_MINUTES &&
    values.REMEMBER_IDLE_MINUTES <= values.REMEMBER_ABSOLUTE_MINUTES &&
    values.SESSION_ABSOLUTE_MINUTES <= values.REMEMBER_ABSOLUTE_MINUTES,
{ message: "Invalid session lifetime ordering" });

const parsed = schema.safeParse(process.env);
if (!parsed.success) throw new Error("Invalid session configuration");

const config = parsed.data;
const production = env.NODE_ENV === "production";
const origin = new URL(env.FRONTEND_URL);
const trusted = new BlockList();

for (const cidr of config.TRUSTED_PROXY_CIDRS.split(",").map(value => value.trim()).filter(Boolean)) {
    const [address, mask, extra] = cidr.split("/");
    const version = isIP(address);
    const max = version === 4 ? 32 : 128;
    if (!version || extra !== undefined || (mask !== undefined && (!/^\d+$/.test(mask) || +mask < 1 || +mask > max))) {
        throw new Error("Invalid trusted proxy address or subnet");
    }
    trusted.addSubnet(address, mask === undefined ? max : Number(mask), version === 4 ? "ipv4" : "ipv6");
}

if (production && (
    origin.protocol !== "https:" || origin.origin !== env.FRONTEND_URL ||
    !config.AUTH_HMAC_SECRET || config.AUTH_HMAC_SECRET.toLowerCase() === env.OTP_HMAC_SECRET.toLowerCase() ||
    !trusted.rules.length
)) {
    throw new Error("Production requires an HTTPS origin, dedicated auth secret and trusted ingress");
}

const ttl = (idle, absolute) => ({ idle: idle * 60000, absolute: absolute * 60000 });

export const sessionConfig = {
    origin: origin.origin,
    host: origin.host,
    production,
    secret: config.AUTH_HMAC_SECRET ? Buffer.from(config.AUTH_HMAC_SECRET, "hex")
        : createHmac("sha256", Buffer.from(env.OTP_HMAC_SECRET, "hex")).update("identra-development-auth").digest(),
    normal: ttl(config.SESSION_IDLE_MINUTES, config.SESSION_ABSOLUTE_MINUTES),
    remember: ttl(config.REMEMBER_IDLE_MINUTES, config.REMEMBER_ABSOLUTE_MINUTES),
    maxActive: config.SESSION_MAX_ACTIVE,
    cookieName: production ? "__Host-identra-session" : "identra-session",
    cookieOptions: { httpOnly: true, secure: production, sameSite: "lax", path: "/" }
};

export const isTrustedProxy = address => {
    if (!address) return false;
    const mapped = address.replace(/^::ffff:(?=\d+\.)/i, "");
    const version = isIP(mapped);
    return version ? trusted.check(mapped, version === 4 ? "ipv4" : "ipv6") : false;
};

export const enforceIngress = (req, res, next) => {
    if (production && (
        !isTrustedProxy(req.socket.remoteAddress) ||
        req.get("host")?.toLowerCase() !== sessionConfig.host ||
        req.get("x-forwarded-host")?.toLowerCase() !== sessionConfig.host ||
        req.get("x-forwarded-proto") !== "https" ||
        !isIP(req.get("x-forwarded-for") ?? "")
    )) {
        return res.status(400).json({ success: false, message: "Invalid request" });
    }

    return next();
};
