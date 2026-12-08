import User from "../users/user.model.js";
import { serializeUser } from "../users/user.serializer.js";
import { hashPassword } from "../../utils/password.js";
import { legalConfig } from "../../config/legal.js";
import { consumeSignupToken, hasSignupToken } from "../verification/verification.service.js";
import { sendMail } from "../mail/mail.service.js";
import { welcomeTemplate } from "../mail/templates/welcome.template.js";

export const registerUser = async (data) => {

    if (!await hasSignupToken(data.email, data.signupToken)) return null;

    const passwordHash = await hashPassword(data.password);
    const user = await User.db.transaction(async session => {
        const verification = await consumeSignupToken(data.email, data.signupToken, session);
        if (!verification) return null;

        const now = new Date();
        return new User({
            name: data.name,
            givenName: data.givenName ?? null,
            familyName: data.familyName ?? null,
            username: data.username ?? null,
            email: data.email,
            emailVerified: true,
            emailVerifiedAt: verification.verifiedAt,
            status: "active",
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
        }).save({ session });
    }, {
        readPreference: "primary",
        readConcern: { level: "snapshot" },
        writeConcern: { w: "majority" }
    });

    if (!user) return null;
    await sendMail(user.email, welcomeTemplate());
    return serializeUser(user);
};
