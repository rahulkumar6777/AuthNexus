import mongoose from "mongoose";

const schema = new mongoose.Schema({
    _id: String,
    purpose: { type: String, required: true, enum: ["recovery", "email", "delete"] },
    stage: { type: String, required: true, enum: ["current", "new", "ready"] },
    revision: { type: String, required: true },
    userId: String,
    sessionId: String,
    sessionVersion: Number,
    sourceEmail: String,
    targetEmail: String,
    otpHash: { type: String, select: false },
    tokenHash: { type: String, select: false },
    attempts: { type: Number, default: 0 },
    sentAt: Date,
    expiresAt: Date,
    purgeAt: { type: Date, required: true, expires: 0 }
}, { versionKey: false });

schema.index({ userId: 1 });

export default mongoose.model("AccountChallenge", schema);
