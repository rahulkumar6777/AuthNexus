import { randomUUID } from "node:crypto";
import SecurityEvent from "./security-event.model.js";
import { authDigest } from "../auth/login-throttle.service.js";
import { sendMail } from "../mail/mail.service.js";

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
    await SecurityEvent.updateOne({ _id: key }, { $setOnInsert: {
        type, ...details, createdAt: now, expiresAt: new Date(now.getTime() + 30 * day)
    } }, { upsert: true }).catch(error => {
        if (error.code !== 11000) throw error;
    });
};

const descriptions = {
    unfamiliar_device: "A sign-in used a browser or device type we haven’t seen recently.",
    suspicious_login: "Your account was signed in after several unsuccessful sign-in attempts.",
    logout_all: "All existing Identra sessions for your account were signed out."
};

export const notifySecurityEvent = async (user, category) => {
    if (category === "unfamiliar_device" && user.preferences?.securityNotifications === false) return;

    try {
        const now = new Date();
        const id = authDigest("notification", [user.userId, category]);
        const result = await SecurityEvent.updateOne(
            { _id: id, expiresAt: { $lte: now } },
            { $set: { type: `notice_${category}`, userId: user.userId, createdAt: now, expiresAt: new Date(now.getTime() + day) } },
            { upsert: true }
        );
        if (!result.modifiedCount && !result.upsertedCount) return;

        const message = descriptions[category];
        await sendMail(user.email, {
            subject: "Identra security notice",
            text: `${message}\nIf you don’t recognize this activity, review your active sessions.`,
            html: `<div style="font-family:Arial,sans-serif;color:#1c553a"><h1>Identra security notice</h1><p>${message}</p><p>If you don’t recognize this activity, review your active sessions.</p></div>`
        });
    } catch (error) {
        if (error.code !== 11000) console.warn("[SECURITY] Notification unavailable");
    }
};
