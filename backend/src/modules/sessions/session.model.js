import mongoose from "mongoose";

const schema = new mongoose.Schema({
    sessionId: { type: String, required: true, unique: true },
    userId: { type: String, required: true },
    tokenHash: { type: String, required: true, unique: true, select: false },
    sessionVersion: { type: Number, required: true },
    browserSessionKey: { type: String, required: true, select: false },
    authTime: { type: Date, required: true },
    amr: { type: [String], required: true },
    createdAt: { type: Date, required: true },
    lastActiveAt: { type: Date, required: true },
    idleExpiresAt: { type: Date, required: true },
    absoluteExpiresAt: { type: Date, required: true },
    purgeAt: { type: Date, required: true, expires: 0 },
    revokedAt: { type: Date, default: null },
    revocationReason: String,
    rememberMe: { type: Boolean, required: true },
    browser: String,
    operatingSystem: String,
    deviceCategory: String
}, { versionKey: false });

schema.index({ userId: 1, revokedAt: 1, lastActiveAt: -1 });
schema.index({ userId: 1, browserSessionKey: 1, revokedAt: 1 });

export default mongoose.model("AuthSession", schema);
