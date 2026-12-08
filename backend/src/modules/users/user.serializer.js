import { calculateAge } from "../../utils/profile.js";

export const serializeUser = (user) => {
    return {
        userId: user.userId,

        name: user.name,
        givenName: user.givenName,
        familyName: user.familyName,
        username: user.username,

        email: user.email,
        emailVerified: user.emailVerified,

        phoneNumber: user.phoneNumber,
        phoneVerified: user.phoneVerified,

        avatar: user.avatar,
        country: user.country,
        birthDate: user.birthDate,
        age: calculateAge(user.birthDate),

        role: user.role,
        status: user.status,

        mfaEnabled: user.mfaEnabled,

        preferences: {
            locale: user.preferences?.locale ?? "en",
            timezone: user.preferences?.timezone ?? "UTC",
            theme: user.preferences?.theme ?? "system",

            securityNotifications:
                user.preferences?.securityNotifications ?? true
        },

        lastLoginAt: user.lastLoginAt,
        createdAt: user.createdAt,
        updatedAt: user.updatedAt
    };
};