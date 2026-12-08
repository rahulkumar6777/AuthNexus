import { redisCommand, redisPrefix } from "../config/redis.js";
import { authDigest } from "../modules/auth/login-throttle.service.js";

const consume = `
local window = tonumber(ARGV[1])
local ceiling = tonumber(ARGV[2])
local count = tonumber(redis.call("GET", KEYS[1])) or 0
local ttl = redis.call("PTTL", KEYS[1])

if ttl < 0 then
    ttl = window
    if ARGV[3] == "fixed" then
        local now = redis.call("TIME")
        local ms = now[1] * 1000 + math.floor(now[2] / 1000)
        ttl = window - ms % window
    end
    redis.call("SET", KEYS[1], 1, "PX", ttl)
    return {1, ttl}
end

if count >= ceiling then return {ceiling + 1, ttl} end
return {redis.call("INCR", KEYS[1]), ttl}
`;

const quotaKey = (scope, identity) => `${redisPrefix}:quota:${authDigest("redis_quota", [scope, identity])}`;

export async function takeQuota(scope, identity, limit, windowMs, mode = "fixed") {
    const [totalHits, ttl] = await redisCommand([
        "EVAL", consume, "1", quotaKey(scope, identity), String(windowMs), String(limit), mode
    ]);
    return { totalHits, resetTime: new Date(Date.now() + ttl), retryAfter: Math.max(1, Math.ceil(ttl / 1000)) };
}

export const redisRateLimitStore = (scope, limit, windowMs) => ({
    // Express uses the namespace to distinguish layered limiters on the same request.
    prefix: `${redisPrefix}:quota:${scope}:`,
    increment: key => takeQuota(scope, key, limit, windowMs, "rolling"),
    decrement: key => redisCommand([
        "EVAL", 'if (tonumber(redis.call("GET", KEYS[1])) or 0) > 0 then return redis.call("DECR", KEYS[1]) end',
        "1", quotaKey(scope, key)
    ]),
    resetKey: key => redisCommand(["DEL", quotaKey(scope, key)])
});
