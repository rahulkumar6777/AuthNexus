import mongoose from "mongoose";

const schema = new mongoose.Schema({
    _id: String,
    kind: { type: String, required: true },
    sealed: { type: String, required: true },
    expiresAt: { type: Date, required: true, expires: 0 },
    createdAt: Date,
    uidHash: String,
    grantHash: String,
    accountId: String,
    clientId: String,
    version: Number,
    organizationEpoch: Number,
    projectEpoch: Number,
    sessionVersion: Number,
    browserSessionId: String,
    consumedAt: Date,
    submittedAt: Date,
    revokedAt: Date
}, { versionKey: false, strict: "throw" });
schema.index({ kind: 1, uidHash: 1 });
schema.index({ grantHash: 1, kind: 1 });
schema.index({ accountId: 1, kind: 1 });
schema.index({ accountId: 1, kind: 1, clientId: 1, createdAt: -1 });
schema.index({ accountId: 1, kind: 1, _id: -1 });

export default mongoose.model("OidcRecord", schema, "oidc_records");
