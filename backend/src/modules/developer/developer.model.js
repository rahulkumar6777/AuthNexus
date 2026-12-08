import mongoose from "mongoose";

const { Schema } = mongoose;
const settings = { versionKey: false, strict: "throw" };
const required = { type: String, required: true };
const publicId = { ...required, immutable: true, unique: true };
const tenantId = { ...required, immutable: true };
const lifecycle = { type: String, enum: ["active", "archived"], default: "active" };

const organization = new Schema({
    organizationId: publicId,
    ownerId: required,
    createdBy: { ...required, immutable: true },
    personalFor: { type: String, immutable: true },
    type: { type: String, enum: ["personal", "team"], required: true, immutable: true },
    name: required,
    slug: { ...required, unique: true },
    description: { type: String, default: "" },
    status: lifecycle,
    archivedAt: Date,
    oauthEpoch: { type: Number, default: 0 },
    revision: { type: Number, default: 0 }
}, { ...settings, timestamps: true });
organization.index({ personalFor: 1 }, { unique: true, partialFilterExpression: { personalFor: { $type: "string" } } });
organization.index({ ownerId: 1, type: 1 });

const membership = new Schema({
    memberId: publicId,
    organizationId: tenantId,
    userId: { ...required, immutable: true },
    role: { type: String, enum: ["owner", "admin", "developer", "viewer"], required: true },
    joinedAt: { type: Date, default: Date.now }
}, settings);
membership.index({ organizationId: 1, userId: 1 }, { unique: true });
membership.index({ organizationId: 1, role: 1 }, { unique: true, partialFilterExpression: { role: "owner" } });
membership.index({ organizationId: 1, memberId: 1 });
membership.index({ userId: 1 });

const invitation = new Schema({
    invitationId: publicId,
    organizationId: tenantId,
    email: required,
    role: { type: String, enum: ["admin", "developer", "viewer"], required: true },
    invitedBy: required,
    tokenHash: { ...required, unique: true, select: false },
    sentAt: { type: Date, required: true },
    expiresAt: { type: Date, required: true, expires: 0 }
}, settings);
invitation.index({ organizationId: 1, email: 1 }, { unique: true });
invitation.index({ organizationId: 1, invitationId: 1 });
invitation.index({ invitedBy: 1 });
invitation.index({ email: 1 });

const transfer = new Schema({
    organizationId: { ...tenantId, unique: true },
    fromUserId: required,
    toUserId: required,
    expiresAt: { type: Date, required: true, expires: 0 }
}, settings);
transfer.index({ toUserId: 1 });

const project = new Schema({
    projectId: publicId,
    organizationId: tenantId,
    name: required,
    slug: required,
    description: { type: String, default: "" },
    createdBy: { ...required, immutable: true },
    status: lifecycle,
    archivedAt: Date,
    oauthEpoch: { type: Number, default: 0 }
}, { ...settings, timestamps: true });
project.index({ organizationId: 1, slug: 1 }, { unique: true });
project.index({ organizationId: 1, projectId: 1 });
project.index({ organizationId: 1, status: 1 });

const audit = new Schema({
    eventId: publicId,
    organizationId: tenantId,
    actorId: required,
    action: required,
    resourceType: { type: String, enum: ["organization", "project", "membership", "invitation", "application"], required: true },
    resourceId: required,
    role: String,
    at: { type: Date, required: true },
    expiresAt: { type: Date, required: true, expires: 0 }
}, settings);
audit.index({ organizationId: 1, at: -1, eventId: -1 });
audit.index({ organizationId: 1, resourceType: 1, resourceId: 1, at: -1, eventId: -1 });

export const Organization = mongoose.model("Organization", organization, "organizations");
export const Membership = mongoose.model("OrganizationMembership", membership, "organization_memberships");
export const Invitation = mongoose.model("OrganizationInvitation", invitation, "organization_invitations");
export const Transfer = mongoose.model("OrganizationOwnershipTransfer", transfer, "organization_ownership_transfers");
export const Project = mongoose.model("DeveloperProject", project, "projects");
export const AuditEvent = mongoose.model("OrganizationAuditEvent", audit, "organization_audit_events");
export const developerModels = [Organization, Membership, Invitation, Transfer, Project, AuditEvent];
