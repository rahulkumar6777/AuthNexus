import { z } from "zod";
import { id } from "../developer/developer.validator.js";
import { signupEmailSchema } from "../verification/verification.validator.js";
import { applicationTypes, environments, scopes, validAddress } from "./application-policy.js";

const name = z.string().trim().min(2).max(80);
const description = z.string().trim().max(500);
const url = z.string().min(1).max(1024);
const list = item => z.array(item).max(10).refine(values => new Set(values).size === values.length, "Remove duplicate entries.");
const brandingUrl = url.refine(value => validAddress(value, { kind: "branding" }), "Use an HTTPS URL without a fragment or credentials.");
const version = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);
const scope = z.enum(scopes.map(entry => entry.name));

export const create = z.object({
    name, applicationType: z.enum(applicationTypes), environment: z.enum(environments),
    redirectUris: list(url).optional()
}).strict();
export const branding = z.object({
    version, name, description, homepage: brandingUrl.nullable(), privacyPolicy: brandingUrl.nullable(),
    termsOfService: brandingUrl.nullable(), supportEmail: signupEmailSchema.nullable()
}).strict();
export const configuration = z.object({
    version, redirectUris: list(url), postLogoutRedirectUris: list(url), allowedOrigins: list(url),
    allowedScopes: list(scope), refreshTokens: z.boolean()
}).strict();
export const issue = z.object({
    expiresInDays: z.number().int().min(1).max(365).nullable(), confirmation: z.literal("GENERATE")
}).strict();
export const rotation = issue.extend({ previousCredentialId: id, confirmation: z.literal("ROTATE") });
export const lifecycle = action => z.object({ confirmation: z.literal(action.toUpperCase()) }).strict();
