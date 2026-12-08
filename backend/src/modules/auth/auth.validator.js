import { z } from "zod";
import { legalConfig } from "../../config/legal.js";
import { signupEmailSchema } from "../verification/verification.validator.js";
import { isValidCountry, isValidBirthDate, normalizePhoneNumber, isValidTimezone, isValidLocale } from "../../utils/profile.js";


export const registerSchema = z.object({

    name: z.string()
        .trim()
        .min(2, "Name is too short")
        .max(100),

    givenName: z.string()
        .trim()
        .min(1)
        .max(50)
        .optional(),

    familyName: z.string()
        .trim()
        .min(1)
        .max(50)
        .optional(),

    username: z.string()
        .trim()
        .toLowerCase()
        .min(3)
        .max(30)
        .regex(
            /^[a-z0-9_]+$/,
            "Username can contain letters, numbers and underscores"
        )
        .optional(),

    email: signupEmailSchema,

    signupToken: z.string().regex(/^[A-Za-z0-9_-]{43}$/, "Invalid signup token"),

    password: z.string()
        .refine(value => value.isWellFormed(), "Password must contain valid Unicode")
        .refine(
            value => Array.from(value).length >= 15,
            "Password must contain at least 15 characters"
        )
        .refine(
            value => Array.from(value).length <= 128,
            "Password is too long"
        ),

    phoneNumber: z.string()
        .trim()
        .max(32)
        .regex(
            /^\+/,
            "Phone number must include country calling code"
        )
        .refine(
            value => normalizePhoneNumber(value) !== null,
            "Invalid phone number"
        )
        .transform(value => normalizePhoneNumber(value))
        .optional(),

    country: z.string()
        .trim()
        .toUpperCase()
        .length(2)
        .refine(
            isValidCountry,
            "Invalid country code"
        )
        .optional(),

    birthDate: z.string()
        .refine(
            isValidBirthDate,
            "Invalid date of birth"
        )
        .optional(),

    preferences: z.object({

        locale: z.string()
            .max(35)
            .refine(
                isValidLocale,
                "Invalid language locale"
            )
            .optional(),

        timezone: z.string()
            .max(100)
            .refine(
                isValidTimezone,
                "Invalid timezone"
            )
            .optional(),

        theme: z.enum([
            "light",
            "dark",
            "system"
        ]).optional()

    }).strict().optional(),

    termsAccepted: z.literal(true),

    termsVersion: z.literal(
        legalConfig.termsVersion
    ),

    privacyNoticeAcknowledged: z.literal(true),

    privacyNoticeVersion: z.literal(
        legalConfig.privacyNoticeVersion
    )

}).strict();
