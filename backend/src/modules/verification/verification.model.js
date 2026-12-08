import mongoose from "mongoose";

const verificationSchema = new mongoose.Schema({
    _id: String,
    purpose: { type: String, required: true, enum: ["signup"] },
    revision: { type: String, required: true },
    issuedAt: [Date],
    failedAt: [Date],
    otpHash: String,
    otpExpiresAt: Date,
    tokenHash: String,
    tokenExpiresAt: Date,
    verifiedAt: Date,
    purgeAt: { type: Date, required: true, expires: 0 }
}, {
    versionKey: false
});

export default mongoose.model("Verification", verificationSchema);
