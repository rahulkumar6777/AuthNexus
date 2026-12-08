import mongoose from "mongoose";

const schema = new mongoose.Schema({
    _id: String,
    type: { type: String, required: true },
    userId: String,
    sessionId: String,
    device: String,
    createdAt: { type: Date, required: true },
    expiresAt: { type: Date, required: true, expires: 0 }
}, { versionKey: false });

schema.index({ userId: 1, type: 1, device: 1, createdAt: -1 });
schema.index({ userId: 1, createdAt: -1, _id: -1 });

export default mongoose.model("SecurityEvent", schema);
