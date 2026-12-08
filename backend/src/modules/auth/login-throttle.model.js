import mongoose from "mongoose";

const schema = new mongoose.Schema({
    _id: String,
    count: Number,
    failures: { type: Number, default: 0 },
    generation: { type: Number, default: 0 },
    nextAttemptAt: Date,
    expiresAt: { type: Date, required: true, expires: 0 }
}, { versionKey: false });

export default mongoose.model("LoginThrottle", schema);
