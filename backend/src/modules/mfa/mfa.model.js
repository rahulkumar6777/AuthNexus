import mongoose from "mongoose";

const factor = new mongoose.Schema({
    _id: String,
    userId: { type: String, required: true, immutable: true },
    type: { type: String, enum: ["totp", "passkey"], required: true },
    name: String,
    secret: { type: String, select: false },
    credentialId: String,
    publicKey: { type: Buffer, select: false },
    deviceType: { type: String, enum: ["singleDevice", "multiDevice"] },
    counter: Number,
    transports: [String],
    lastStep: Number,
    lastUsedAt: Date,
    enrolledAt: Date
}, { timestamps: true, versionKey: false });
factor.index({ userId: 1, type: 1 });
factor.index({ credentialId: 1 }, { unique: true, partialFilterExpression: { credentialId: { $type: "string" } } });
factor.index({ type: 1, userId: 1 }, { unique: true, partialFilterExpression: { type: "totp" } });

const challenge = new mongoose.Schema({
    _id: String,
    userId: String,
    sessionId: String,
    sessionVersion: Number,
    purpose: { type: String, required: true },
    rememberMe: Boolean,
    suspicious: Boolean,
    attempts: { type: Number, default: 0 },
    challenge: String,
    secret: { type: String, select: false },
    expiresAt: { type: Date, required: true }
}, { versionKey: false });
challenge.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
challenge.index({ userId: 1 });

const backup = new mongoose.Schema({
    _id: String,
    userId: { type: String, required: true },
    usedAt: { type: Date, default: null },
    generatedAt: Date
}, { versionKey: false });
backup.index({ userId: 1, usedAt: 1 });

export const MfaFactor = mongoose.model("MfaFactor", factor);
export const MfaChallenge = mongoose.model("MfaChallenge", challenge);
export const BackupCode = mongoose.model("MfaBackupCode", backup);
