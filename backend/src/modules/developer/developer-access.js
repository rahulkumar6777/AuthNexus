import { randomUUID } from "node:crypto";
import { AccountError } from "../account/account.error.js";
import { authTransaction, lockSessionAccount } from "../sessions/session.service.js";
import { developerConfig } from "./developer.config.js";
import { AuditEvent, Membership, Organization } from "./developer.model.js";

const appEdit = ["application.read", "application.create", "application.update", "application.branding.update"];
const appAdmin = [...appEdit, "application.lifecycle", "application.credentials"];
const matrix = {
    owner: ["read", "settings", "lifecycle", "people", "ownership", "projects", "projectLifecycle", "activity", ...appAdmin],
    admin: ["read", "settings", "people", "projects", "projectLifecycle", "activity", ...appAdmin],
    developer: ["read", "projects", "activity", ...appEdit],
    viewer: ["read", "application.read"]
};

export const unavailable = () => new AccountError(404, "Workspace or resource not found.");
export const forbidden = () => new AccountError(403, "You don’t have permission for this action.");
export const conflict = message => new AccountError(409, message);

export const can = (role, permission) => Boolean(matrix[role]?.includes(permission));
export const canManageRole = (actor, target) => target !== "owner" && (actor === "owner" ||
    (actor === "admin" && ["developer", "viewer"].includes(target)));

export const requireDeveloperTerms = (user, acceptedVersion) => {
    const current = developerConfig.terms?.version;
    if (!current || user.developerTerms?.version === current) return false;
    if (acceptedVersion !== current) throw new AccountError(403, "Accept the current developer terms to continue.");
    return true;
};

export const readTenant = async (userId, organizationId, permission = "read") => {
    const member = await Membership.findOne({ userId, organizationId }).lean();
    if (!member) throw unavailable();
    const organization = await Organization.findOne({ organizationId }).lean();
    if (!organization) throw unavailable();
    if (!can(member.role, permission)) throw forbidden();
    return { organization, member };
};

export const writeTenant = (auth, organizationId, permission, work, { archived = false, terms = true } = {}) =>
    authTransaction(async session => {
        const user = await lockSessionAccount(auth, session);
        if (terms) requireDeveloperTerms(user);
        if (!await Membership.exists({ userId: user.userId, organizationId }).session(session)) throw unavailable();
        const organization = await Organization.findOneAndUpdate({ organizationId }, { $inc: { revision: 1 } },
            { session, returnDocument: "after", timestamps: false });
        if (!organization) throw unavailable();

        const member = await Membership.findOne({ userId: user.userId, organizationId }).session(session);
        if (!member) throw unavailable();
        if (!can(member.role, permission)) throw forbidden();
        if (organization.status !== "active" && !archived) throw conflict("This workspace is archived.");
        return work({ user, organization, member, session });
    });

export const writeAudit = ({ organization, user, session }, action, resourceType, resourceId, role) => {
    const at = new Date();
    return new AuditEvent({
        eventId: randomUUID(), organizationId: organization.organizationId, actorId: user.userId, action,
        resourceType, resourceId, role, at, expiresAt: new Date(at.getTime() + developerConfig.auditMs)
    }).save({ session });
};

export const organizationView = (organization, member) => ({
    organizationId: organization.organizationId, name: organization.name, slug: organization.slug,
    description: organization.description, type: organization.type, status: organization.status,
    role: member.role, createdAt: organization.createdAt, archivedAt: organization.archivedAt ?? null,
    permissions: [...(matrix[member.role] ?? [])],
    assignableRoles: ["admin", "developer", "viewer"].filter(role => canManageRole(member.role, role))
});
