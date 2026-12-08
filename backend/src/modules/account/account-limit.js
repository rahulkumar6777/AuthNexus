import { ipKeyGenerator } from "express-rate-limit";
import { authDigest } from "../auth/login-throttle.service.js";
import VerificationRateLimit from "../verification/verification-rate-limit.model.js";

export async function withinAccountLimit(scope, identity, max, windowMs = 900000) {
    const now = Date.now();
    const bucket = Math.floor(now / windowMs);
    const purgeAt = new Date((bucket + 1) * windowMs);
    const key = { _id: authDigest("account_quota", [scope, identity, bucket]) };
    const update = { $inc: { count: 1 } };
    const options = { returnDocument: "after", lean: true };
    let counter = await VerificationRateLimit.findOneAndUpdate({ ...key, count: { $lt: max } }, update, options);
    if (!counter) {
        try {
            await VerificationRateLimit.create({ ...key, count: 1, purgeAt });
            return true;
        } catch (error) {
            if (error.code !== 11000) throw error;
            counter = await VerificationRateLimit.findOneAndUpdate({ ...key, count: { $lt: max } }, update, options);
        }
    }
    return Boolean(counter);
}

export const accountLimiter = (scope, max, perUser) => async (req, res, next) => {
    const accepted = await withinAccountLimit(`${scope}:ip`, ipKeyGenerator(req.ip), max);
    if (accepted && (!perUser || await withinAccountLimit(`${scope}:user`, req.auth.userId, perUser))) return next();
    return res.set("Retry-After", String(Math.ceil((900000 - Date.now() % 900000) / 1000)))
        .status(429).json({ success: false, message: "Too many requests. Please try again later." });
};
