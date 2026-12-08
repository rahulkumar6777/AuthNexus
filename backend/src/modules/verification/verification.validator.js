import { z } from "zod";

export const signupEmailSchema = z.string()
    .trim()
    .toLowerCase()
    .max(254)
    .email("Invalid email address");

export const sendOtpSchema = z.object({
    email: signupEmailSchema
}).strict();

export const verifyOtpSchema = sendOtpSchema.extend({
    otp: z.string().regex(/^[0-9]{6}$/, "Enter a six-digit code")
}).strict();
