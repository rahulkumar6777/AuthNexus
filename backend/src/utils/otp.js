import { createHmac, randomInt, timingSafeEqual } from "node:crypto";
import { env } from "../lib/env.js";

export const generateOtp = () => String(randomInt(1_000_000)).padStart(6, "0");

export const hashOtp = (email, otp) => createHmac(
    "sha256", Buffer.from(env.OTP_HMAC_SECRET, "hex")
).update(JSON.stringify(["signup", email, otp])).digest("hex");

export const matchesOtp = (hash, expectedHash) => timingSafeEqual(
    Buffer.from(hash, "hex"), Buffer.from(expectedHash, "hex")
);
