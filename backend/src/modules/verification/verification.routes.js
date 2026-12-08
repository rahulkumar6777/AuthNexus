import { Router } from "express";
import { ipKeyGenerator } from "express-rate-limit";
import { takeQuota } from "../../utils/request-quota.js";
import { validate } from "../../middleware/validate.middleware.js";
import { sendOtp, verifyOtp } from "./verification.controller.js";
import { sendOtpSchema, verifyOtpSchema } from "./verification.validator.js";

const router = Router();

const limitByIp = (scope, limit) => async (req, res, next) => {
    const result = await takeQuota(`signup:${scope}:ip`, ipKeyGenerator(req.ip), limit, 15 * 60_000);
    if (result.totalHits > limit) {
        res.set("Retry-After", String(result.retryAfter));
        return res.status(429).json({ success: false, message: "Too many requests" });
    }

    return next();
};

const sendLimiter = limitByIp("send", 20);
router.post("/send-otp", sendLimiter, validate(sendOtpSchema), sendOtp);
router.post("/resend-otp", sendLimiter, validate(sendOtpSchema), sendOtp);
router.post("/verify-otp", limitByIp("verify", 40), validate(verifyOtpSchema), verifyOtp);

export default router;
