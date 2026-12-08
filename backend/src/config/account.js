import { z } from "zod";

const seconds = (fallback, min, max) => z.coerce.number().int().min(min).max(max).default(fallback);

const config = z.object({
    ACCOUNT_OTP_SECONDS: seconds(300, 60, 600),
    ACCOUNT_OTP_COOLDOWN_SECONDS: seconds(60, 15, 300),
    ACCOUNT_OTP_ATTEMPTS: seconds(5, 1, 10),
    ACCOUNT_RESET_SECONDS: seconds(900, 60, 1800),
    ACCOUNT_RECENT_AUTH_SECONDS: seconds(300, 60, 900)
}).refine(values => values.ACCOUNT_OTP_COOLDOWN_SECONDS < values.ACCOUNT_OTP_SECONDS);

const parsed = config.safeParse(process.env);
if (!parsed.success) throw new Error("Invalid account verification configuration");

export const accountConfig = {
    otpMs: parsed.data.ACCOUNT_OTP_SECONDS * 1000,
    cooldownMs: parsed.data.ACCOUNT_OTP_COOLDOWN_SECONDS * 1000,
    attempts: parsed.data.ACCOUNT_OTP_ATTEMPTS,
    resetMs: parsed.data.ACCOUNT_RESET_SECONDS * 1000,
    recentMs: parsed.data.ACCOUNT_RECENT_AUTH_SECONDS * 1000
};
