import { z } from "zod";

export const challengeId = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
export const totpCode = z.string().regex(/^\d{6}$/);
export const credentialResponse = z.object({ id: z.string().min(1).max(1024).regex(/^[A-Za-z0-9_-]+$/),
    rawId: z.string().max(1024), type: z.literal("public-key"), response: z.record(z.string(), z.unknown()) }).passthrough();
const totp = z.object({ method: z.literal("totp"), code: totpCode }).strict();
const assertion = z.object({ method: z.literal("passkey"), response: credentialResponse }).strict();
export const stepUpProof = z.union([totp, assertion.extend({ challengeId })]);
export const mfaLoginProof = z.union([totp, assertion.extend({ discoverable: z.boolean().optional() }),
    z.object({ method: z.literal("backup"), code: z.string().trim().max(35) }).strict()]);
