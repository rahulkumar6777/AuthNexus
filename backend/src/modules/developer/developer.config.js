import { z } from "zod";
import "../../lib/env.js";

const schema = z.object({
    DEVELOPER_INVITE_HOURS: z.coerce.number().int().min(1).max(336).default(168),
    DEVELOPER_AUDIT_DAYS: z.coerce.number().int().min(30).max(365).default(90),
    DEVELOPER_TERMS_VERSION: z.string().trim().max(64).default(""),
    DEVELOPER_TERMS_URL: z.string().trim().max(500).default("")
}).refine(value => {
    if (!value.DEVELOPER_TERMS_URL && !value.DEVELOPER_TERMS_VERSION) return true;
    try {
        const url = new URL(value.DEVELOPER_TERMS_URL);
        return Boolean(value.DEVELOPER_TERMS_VERSION && url.protocol === "https:" && !url.username && !url.password);
    } catch {
        return false;
    }
});

const config = schema.safeParse(process.env);
if (!config.success) throw new Error("Invalid developer platform configuration");

export const developerConfig = {
    inviteMs: config.data.DEVELOPER_INVITE_HOURS * 3600000,
    auditMs: config.data.DEVELOPER_AUDIT_DAYS * 86400000,
    terms: config.data.DEVELOPER_TERMS_VERSION ? {
        version: config.data.DEVELOPER_TERMS_VERSION,
        url: config.data.DEVELOPER_TERMS_URL
    } : null,
    maxMemberships: 50,
    maxMembers: 100,
    maxProjects: 100,
    maxPendingInvites: 30
};
