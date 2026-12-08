import { ipKeyGenerator } from "express-rate-limit";
import { takeQuota } from "../../utils/request-quota.js";

const accountWindow = 900000;

export async function withinAccountLimit(scope, identity, max, windowMs = accountWindow) {
    const result = await takeQuota(scope, identity, max, windowMs);
    return result.totalHits <= max;
}

export const accountLimiter = (scope, max, perUser) => async (req, res, next) => {
    const ip = await takeQuota(`${scope}:ip`, ipKeyGenerator(req.ip), max, accountWindow);
    if (ip.totalHits > max) return reject(res, ip.retryAfter);
    if (perUser) {
        const user = await takeQuota(`${scope}:user`, req.auth.userId, perUser, accountWindow);
        if (user.totalHits > perUser) return reject(res, user.retryAfter);
    }
    return next();
};

function reject(res, retryAfter) {
    return res.set("Retry-After", String(retryAfter))
        .status(429).json({ success: false, message: "Too many requests. Please try again later." });
}
