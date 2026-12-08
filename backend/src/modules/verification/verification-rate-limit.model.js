import mongoose from "mongoose";

const verificationRateLimitSchema = new mongoose.Schema({
    _id: String,
    count: Number,
    purgeAt: { type: Date, required: true, expires: 0 }
}, {
    versionKey: false
});

export default mongoose.model("VerificationRateLimit", verificationRateLimitSchema);
