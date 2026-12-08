import rateLimit from "express-rate-limit";
import { redisRateLimitStore } from "../utils/request-quota.js";

const minute = 60_000;
const message = { success: false, message: "Too many requests. Please try again later." };

function limiter(scope, limit, minutes) {
    const windowMs = minutes * minute;
    return rateLimit({
        windowMs,
        limit,
        store: redisRateLimitStore(`api:${scope}:ip`, limit, windowMs),
        standardHeaders: true,
        legacyHeaders: false,
        message
    });
}

const health = /^\/health\/?$/i;
const login = /^\/auth\/login\/?$/i;
const signup = /^\/auth\/(?:signup(?:\/|$)|register\/?$)/i;
const recovery = /^\/auth\/(?:password(?:\/|$)|reauthenticate\/?$)/i;
const mfa = /^\/auth\/mfa(?:\/|$)/i;
const auth = /^\/auth(?:\/|$)/i;
const account = /^\/account(?:\/|$)/i;
const developer = /^\/(?:developer|organizations|invitations)(?:\/|$)/i;
const sessionRead = /^\/auth\/(?:me|sessions)\/?$/i;
const legalRead = /^\/auth\/legal\/?$/i;
const mediaRead = /^\/(?:account\/avatar\/[^/]+|organizations\/[^/]+\/projects\/[^/]+\/applications\/[^/]+\/logo\/[^/]+)\/?$/i;

const readLimits = [
    [sessionRead, limiter("session-read", 180, 1)],
    [legalRead, limiter("legal-read", 120, 1)],
    [mediaRead, limiter("media-read", 120, 1)],
    [account, limiter("account-read", 180, 1)],
    [developer, limiter("developer-read", 360, 1)]
];

const writeLimits = [
    [login, limiter("login", 100, 10)],
    [signup, limiter("signup", 100, 10)],
    [recovery, limiter("recovery", 100, 10)],
    [mfa, limiter("mfa", 100, 10)],
    [auth, limiter("auth-write", 100, 10)],
    [account, limiter("account-write", 100, 10)],
    [developer, limiter("developer-write", 100, 10)]
];

const other = limiter("other", 100, 10);

export function apiRateLimit(req, res, next) {
    const read = req.method === "GET" || req.method === "HEAD";
    const path = req.path;
    if (read && health.test(path)) return next();
    const match = (read ? readLimits : writeLimits).find(([pattern]) => pattern.test(path));
    const limit = match?.[1] ?? other;
    return limit(req, res, next);
}
