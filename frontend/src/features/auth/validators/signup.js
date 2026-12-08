import { z } from "zod";
import countries from "i18n-iso-countries";

const regionNames = new Intl.DisplayNames(["en"], { type: "region" });

export const countryOptions = Object.keys(countries.getAlpha2Codes())
    .map(code => ({ code, label: regionNames.of(code) }))
    .sort((first, second) => first.label.localeCompare(second.label));

export const emailSchema = z.object({
    email: z.string().trim().toLowerCase().max(254).email("Enter a valid email address.")
});

const optionalText = (schema) => z.string().trim().transform(value => value || undefined).pipe(schema.optional());
const optionalChoice = (validator, message) => optionalText(z.string().refine(validator, message));
const isLocale = (value) => {
    try {
        return Intl.getCanonicalLocales(value).length === 1;
    } catch {
        return false;
    }
};
const isTimezone = (value) => {
    try {
        new Intl.DateTimeFormat("en", { timeZone: value });
        return true;
    } catch {
        return false;
    }
};
const resolveCountry = (value) => countryOptions.find(option =>
    option.code === value.toUpperCase() || option.label.toLowerCase() === value.toLowerCase());

export const profileSchema = z.object({
    name: z.string().trim().min(2, "Enter your full name.").max(100, "Use at most 100 characters."),
    phoneNumber: optionalText(z.string().max(32).regex(/^\+/, "Include the country calling code, starting with +.")),
    country: optionalText(z.string().transform(value => resolveCountry(value)?.code)
        .pipe(z.string({ error: "Choose a country from the list." }))),
    birthDate: optionalText(z.iso.date("Enter a valid date.")
        .refine(value => value >= "1900-01-01" && value <= new Date().toISOString().slice(0, 10), "Enter a date between 1900 and today.")),
    password: z.string().refine(value => value.isWellFormed(), "Use valid Unicode characters.")
        .refine(value => [...value].length >= 15, "Use at least 15 characters.")
        .refine(value => [...value].length <= 128, "Use at most 128 characters."),
    confirmation: z.string().min(1, "Confirm your password."),
    preferences: z.object({
        locale: optionalChoice(isLocale, "Enter a language tag such as en or en-GB."),
        timezone: optionalChoice(isTimezone, "Enter a timezone such as Europe/London."),
        theme: z.enum(["system", "light", "dark"])
    }),
    termsAccepted: z.boolean().refine(Boolean, "Accept the terms to continue."),
    privacyNoticeAcknowledged: z.boolean().refine(Boolean, "Acknowledge the privacy notice to continue.")
}).refine(data => data.password === data.confirmation, {
    path: ["confirmation"],
    message: "The passwords don’t match."
});

export const emptyProfile = {
    name: "", phoneNumber: "", country: "", birthDate: "",
    password: "", confirmation: "", preferences: { locale: "", timezone: "", theme: "system" },
    termsAccepted: false, privacyNoticeAcknowledged: false
};
