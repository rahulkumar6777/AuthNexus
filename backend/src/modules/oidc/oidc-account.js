import { randomUUID } from "node:crypto";
import User from "../users/user.model.js";
import { eligibleAccount, versionQuery } from "../sessions/session.service.js";

export const subjectPattern = /^[a-f0-9-]{36}$/;
const baseClaims = {
    openid: ["sub", "acr", "amr"],
    profile: ["name", "given_name", "family_name", "preferred_username", "locale", "zoneinfo", "updated_at"],
    email: ["email", "email_verified"],
    phone: ["phone_number", "phone_number_verified"],
    offline_access: []
};
export const oidcClaims = baseClaims;

export async function findSubject(userId) {
    const record = await User.findOne({ userId, ...eligibleAccount }).select("+oidcSubject");
    return record?.oidcSubject;
}

export async function ensureSubject(auth) {
    const filter = { userId: auth.record.userId, ...eligibleAccount, ...versionQuery(auth.record.sessionVersion) };
    const record = await User.findOneAndUpdate({ ...filter, oidcSubject: { $exists: false } },
        { $set: { oidcSubject: randomUUID() } }, { returnDocument: "after" }).select("+oidcSubject");
    if (record) return record.oidcSubject;
    const existing = await User.findOne(filter).select("+oidcSubject");
    return existing?.oidcSubject;
}

export async function oidcFindAccount(ctx, accountId) {
    if (typeof accountId !== "string" || !subjectPattern.test(accountId)) return undefined;
    const user = await User.findOne({ oidcSubject: accountId, ...eligibleAccount }).lean();
    if (!user) return undefined;
    return {
        accountId,
        claims: async () => ({
            sub: accountId, name: user.name, given_name: user.givenName || undefined,
            family_name: user.familyName || undefined, preferred_username: user.username || undefined,
            locale: user.preferences?.locale || undefined, zoneinfo: user.preferences?.timezone || undefined,
            updated_at: user.updatedAt ? Math.floor(user.updatedAt.getTime() / 1000) : undefined,
            email: user.email, email_verified: user.emailVerified === true,
            phone_number: user.phoneNumber || undefined,
            phone_number_verified: user.phoneNumber ? user.phoneVerified === true : undefined
        })
    };
}
