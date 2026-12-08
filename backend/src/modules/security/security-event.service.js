import { randomUUID } from "node:crypto";
import SecurityEvent from "./security-event.model.js";
import { authDigest } from "../auth/login-throttle.service.js";
import { sendMail } from "../mail/mail.service.js";
import User from "../users/user.model.js";

const day = 86400000;

export const recordSecurityEvent = (type, details = {}, session) => {
    const now = new Date();
    return new SecurityEvent({
        _id: randomUUID(), type, ...details, createdAt: now, expiresAt: new Date(now.getTime() + 30 * day)
    }).save({ session });
};

export const recordSampledEvent = async (type, identity, details = {}) => {
    const now = new Date();
    const key = authDigest(type, [identity, Math.floor(now.getTime() / 60000)]);
    const store = session => SecurityEvent.updateOne({ _id: key }, { $setOnInsert: {
        type, ...details, createdAt: now, expiresAt: new Date(now.getTime() + 30 * day)
    } }, { upsert: true, session });

    try {
        if (!details.userId) await store();
        else await User.db.transaction(async session => {
            const account = await User.updateOne({ userId: details.userId }, { $inc: { authRevision: 1 } }, { session });
            if (account.matchedCount) await store(session);
        }, { writeConcern: { w: "majority" } });
    } catch (error) {
        if (error.code !== 11000) throw error;
    }
};

const descriptions = {
    unfamiliar_device: "A sign-in used a browser or device type we haven’t seen recently.",
    suspicious_login: "Your account was signed in after several unsuccessful sign-in attempts.",
    logout_all: "All existing Identra sessions for your account were signed out.",
    password_reset: "Your Identra password was reset. All existing sessions were signed out.",
    password_changed: "Your Identra password was changed. All existing sessions were signed out.",
    email_changed_old: "Your Identra sign-in email address was changed. All existing sessions were signed out.",
    email_changed_new: "This is now your verified Identra sign-in address. All existing sessions were signed out.",
    account_deleted: "Your Identra account was deleted. All existing sessions were signed out.",
    application_secret_generated: "A client secret was generated for an application in your Identra workspace.",
    application_secret_rotated: "A client secret was replaced for an application in your Identra workspace.",
    application_secret_revoked: "A client secret was revoked for an application in your Identra workspace.",
    mfa_factor_added: "An authentication method was added or replaced. Existing sessions were signed out.",
    mfa_factor_removed: "An authentication method was removed. Existing sessions were signed out.",
    mfa_backup_regenerated: "New recovery codes were generated. Previous codes are invalid and existing sessions were signed out.",
    mfa_backup_used: "A one-time recovery code was used to sign in to your Identra account."
};

export const notifySecurityEvent = async (user, category, resourceId) => {
    if (category === "unfamiliar_device" && user.preferences?.securityNotifications === false) return;

    try {
        const now = new Date();
        const id = authDigest("notification", [user.userId, category, user.email, ...(resourceId ? [resourceId] : [])]);
        const claim = session => SecurityEvent.updateOne(
            { _id: id, expiresAt: { $lte: now } },
            { $set: { type: `notice_${category}`, ...(category === "account_deleted" ? {} : { userId: user.userId }),
                createdAt: now, expiresAt: new Date(now.getTime() + day) } },
            { upsert: true, session }
        );
        const result = category === "account_deleted" ? await claim() : await User.db.transaction(async session => {
            const account = await User.updateOne({ userId: user.userId }, { $inc: { authRevision: 1 } }, { session });
            return account.matchedCount ? claim(session) : null;
        }, { writeConcern: { w: "majority" } });
        if (!result) return;
        if (!result.modifiedCount && !result.upsertedCount) return;

        const message = descriptions[category];
        const guidance = category === "account_deleted" ? "This address no longer signs in to that account."
            : "If you don’t recognize this activity, review your account security.";
        await sendMail(user.email, {
            subject: "Identra security notice",
            text: `${message}\n${guidance}`,
            html: `<div style="font-family:Arial,sans-serif;color:#1c553a"><h1>Identra security notice</h1><p>${message}</p><p>${guidance}</p></div>`
        });
    } catch (error) {
        if (error.code !== 11000) console.warn("[SECURITY] Notification unavailable");
    }
};
