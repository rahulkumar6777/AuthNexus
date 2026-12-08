import { z } from "zod";
import { signupEmailSchema } from "../verification/verification.validator.js";
import { registerSchema } from "../auth/auth.validator.js";
import { stepUpProof } from "../mfa/mfa.validator.js";
import { isValidBirthDate, isValidCountry, isValidLocale, isValidTimezone, normalizePhoneNumber } from "../../utils/profile.js";

export const currentPassword = z.string().min(1).max(256).refine(value => value.isWellFormed());
const newPassword = registerSchema.shape.password;
const otp = z.string().regex(/^[0-9]{6}$/);
const token = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
const patch = shape => z.object(shape).strict().refine(value => Object.keys(value).length !== 0);
const nullableText = max => z.string().trim().min(1).max(max).nullable().optional();

export const emailBody = z.object({ email: signupEmailSchema }).strict();
export const recoveryVerifyBody = emailBody.extend({ otp }).strict();
export const recoveryResetBody = emailBody.extend({ token, password: newPassword }).strict();
export const passwordChangeBody = z.object({ currentPassword, password: newPassword }).strict();
export const reauthenticateBody = z.object({ currentPassword: currentPassword.optional(), factor: stepUpProof.optional() }).strict()
    .refine(body => body.currentPassword !== undefined || body.factor?.method === "passkey");
export const otpBody = z.object({ otp }).strict();
export const confirmBody = z.object({ token }).strict();
export const deleteBody = confirmBody.extend({ confirmation: z.literal("DELETE") }).strict();

const locale = z.string().max(35).refine(isValidLocale, "Enter a valid language tag.");
const timezone = z.string().max(100).refine(isValidTimezone, "Choose a valid time zone.");
const phone = z.string().trim().max(32).refine(value => value.startsWith("+") && Boolean(normalizePhoneNumber(value)),
    "Enter a valid international phone number.").transform(normalizePhoneNumber);

export const profileBody = patch({
    name: z.string().trim().min(2).max(100).optional(),
    givenName: nullableText(50),
    familyName: nullableText(50),
    username: z.string().trim().toLowerCase().regex(/^[a-z0-9_]{3,30}$/).nullable().optional(),
    country: z.string().trim().toUpperCase().refine(isValidCountry, "Choose a valid country.").nullable().optional(),
    birthDate: z.string().refine(isValidBirthDate, "Enter a valid date of birth.").nullable().optional(),
    phoneNumber: phone.nullable().optional(),
    locale: locale.optional(),
    timezone: timezone.optional()
});

export const preferencesBody = patch({
    locale: locale.optional(),
    timezone: timezone.optional(),
    theme: z.enum(["system", "light", "dark"]).optional(),
    securityNotifications: z.boolean().optional()
});
