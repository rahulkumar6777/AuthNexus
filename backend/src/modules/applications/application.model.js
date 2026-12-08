import mongoose from "mongoose";
import { applicationTypes, environments } from "./application-policy.js";

const required = { type: String, required: true };
const immutable = { ...required, immutable: true };
const unique = { ...immutable, unique: true };
const sealed = new mongoose.Schema({
    keyId: required, iv: Buffer, ciphertext: Buffer, tag: Buffer
}, { _id: false });
const credential = new mongoose.Schema({
    credentialId: required, createdAt: Date, expiresAt: Date, revokedAt: Date,
    sealed: { type: sealed, select: false }
}, { _id: false });

const schema = new mongoose.Schema({
    applicationId: unique,
    clientId: unique,
    organizationId: immutable,
    projectId: immutable,
    applicationType: { ...immutable, enum: applicationTypes },
    environment: { ...immutable, enum: environments },
    name: required,
    description: { type: String, default: "" },
    homepage: String,
    privacyPolicy: String,
    termsOfService: String,
    supportEmail: String,
    logo: { type: String, select: false },
    logoRevision: String,
    redirectUris: [String],
    postLogoutRedirectUris: [String],
    allowedOrigins: [String],
    allowedScopes: [String],
    refreshTokens: { type: Boolean, default: false },
    credential,
    status: { type: String, enum: ["disabled", "active", "archived"], default: "disabled" },
    configurationVersion: { type: Number, default: 1 },
    createdBy: immutable,
    updatedBy: required,
    disabledAt: Date,
    archivedAt: Date
}, { timestamps: true, strict: "throw", versionKey: false });
schema.index({ organizationId: 1, projectId: 1, applicationId: 1 });

const reserved = new mongoose.Schema({ _id: String }, { versionKey: false });
export const Application = mongoose.model("OAuthApplication", schema, "oauth_applications");
export const ClientId = mongoose.model("OAuthClientId", reserved, "oauth_client_ids");
