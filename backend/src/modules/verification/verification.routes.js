import { Router } from "express";
import { ipKeyGenerator } from "express-rate-limit";
import { hashToken } from "../../utils/token.js";
import { validate } from "../../middleware/validate.middleware.js";
import VerificationRateLimit from "./verification-rate-limit.model.js";
import { sendOtp, verifyOtp } from "./verification.controller.js";
import { sendOtpSchema, verifyOtpSchema } from "./verification.validator.js";

const router = Router();

const limitByIp = (scope, limit) => async (req, res, next) => {
    const windowMs = 15 * 60_000;
    const bucket = Math.floor(Date.now() / windowMs);
    const purgeAt = new Date((bucket + 1) * windowMs);
    const key = { _id: `${scope}:${bucket}:${hashToken(ipKeyGenerator(req.ip))}` };
    const update = { $inc: { count: 1 }, $setOnInsert: { purgeAt } };

    let counter;
    try {
        counter = await VerificationRateLimit.findOneAndUpdate(key, update, {
            upsert: true, returnDocument: "after"
        });
    } catch (error) {
        if (error.code !== 11000) throw error;
        counter = await VerificationRateLimit.findOneAndUpdate(key, update, {
            returnDocument: "after"
        });
    }

    if (!counter || counter.count > limit) {
        res.set("Retry-After", String(Math.max(1, Math.ceil((purgeAt - Date.now()) / 1000))));
        return res.status(429).json({ success: false, message: "Too many requests" });
    }

    return next();
};

router.use((req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
});

const sendLimiter = limitByIp("send", 20);
router.post("/send-otp", sendLimiter, validate(sendOtpSchema), sendOtp);
router.post("/resend-otp", sendLimiter, validate(sendOtpSchema), sendOtp);
router.post("/verify-otp", limitByIp("verify", 40), validate(verifyOtpSchema), verifyOtp);

export default router;
