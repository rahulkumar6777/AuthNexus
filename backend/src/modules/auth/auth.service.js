import User from "../users/user.model.js";
import { serializeUser } from "../users/user.serializer.js";
import { hashPassword } from "../../utils/password.js";
import { legalConfig } from "../../config/legal.js";

export const registerUser = async (data) => {

    const passwordHash = await hashPassword(
        data.password
    );

    const now = new Date();
    const user = await User.create({
        name: data.name,
        givenName: data.givenName ?? null,
        familyName: data.familyName ?? null,
        username: data.username ?? null,
        email: data.email,
        phoneNumber: data.phoneNumber ?? null,
        country: data.country ?? null,
        birthDate: data.birthDate ?? null,
        passwordHash,
        preferences: {
            locale: data.preferences?.locale ?? "en",
            timezone: data.preferences?.timezone ?? "UTC",
            theme: data.preferences?.theme ?? "system"
        },
        legal: {
            termsAcceptedAt: now,
            termsVersion: legalConfig.termsVersion,
            privacyNoticeVersion: legalConfig.privacyNoticeVersion,
            privacyNoticeAcknowledgedAt: now
        }
    });

    return serializeUser(user);
};