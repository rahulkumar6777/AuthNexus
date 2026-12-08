import { randomUUID } from "node:crypto";
import User from "../users/user.model.js";
import { authTransaction, eligibleAccount, lockSessionAccount } from "../sessions/session.service.js";
import { developerConfig } from "./developer.config.js";
import { AuditEvent, Invitation, Membership, Organization, Project, Transfer } from "./developer.model.js";
import { deletePersonalApplications } from "../applications/application.service.js";
import { can, canManageRole, conflict, forbidden, organizationView, readTenant, requireDeveloperTerms, unavailable, writeAudit, writeTenant } from "./developer-access.js";

const pageSize = 25;
const duplicate = error => error.code === 11000;
const escapeSearch = value => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const prefix = text => new RegExp(`^${escapeSearch(text)}`, "i");
const page = (items, field) => ({
    items: items.slice(0, pageSize),
    nextCursor: items.length > pageSize ? items[pageSize - 1][field] : null
});

export async function listOrganizations(userId) {
    const memberships = await Membership.find({ userId }).limit(developerConfig.maxMemberships).lean();
    const organizations = await Organization.find({ organizationId: { $in: memberships.map(row => row.organizationId) } })
        .sort({ type: 1, name: 1, organizationId: 1 }).lean();
    const byId = new Map(memberships.map(row => [row.organizationId, row]));
    return organizations.map(organization => organizationView(organization, byId.get(organization.organizationId)));
}

export const developerIdentity = async user => ({
    terms: developerConfig.terms,
    accepted: !developerConfig.terms || user.developerTerms?.version === developerConfig.terms.version,
    organizations: await listOrganizations(user.userId)
});

const acceptTerms = async (user, version, session) => {
    if (requireDeveloperTerms(user, version)) {
        await User.updateOne({ userId: user.userId }, { $set: { developerTerms: {
            version, acceptedAt: new Date()
        } } }, { session });
    }
};

export const acceptDeveloperTerms = (auth, version) => authTransaction(async session => {
    const user = await lockSessionAccount(auth, session);
    await acceptTerms(user, version, session);
});

export async function createWorkspace(auth, data, type) {
    try {
        return await authTransaction(async session => {
            const user = await lockSessionAccount(auth, session);
            await acceptTerms(user, data.termsVersion, session);
            const personal = type === "personal";

            if (personal) {
                const existing = await Organization.findOne({ personalFor: user.userId }).session(session);
                if (existing) {
                    const member = await Membership.findOne({ organizationId: existing.organizationId, userId: user.userId }).session(session);
                    if (!member || member.role !== "owner") throw unavailable();
                    return organizationView(existing, member);
                }
            }
            if (await Membership.countDocuments({ userId: user.userId }).session(session) >= developerConfig.maxMemberships) {
                throw conflict("You’ve reached the workspace limit.");
            }
            const organizationId = randomUUID();
            const organization = await new Organization({
                organizationId, ownerId: user.userId, createdBy: user.userId, type, name: data.name,
                slug: personal ? `personal-${organizationId}` : data.slug,
                description: data.description,
                ...(personal ? { personalFor: user.userId } : {})
            }).save({ session });
            const member = await new Membership({
                organizationId, userId: user.userId, memberId: randomUUID(), role: "owner"
            }).save({ session });
            await writeAudit({ organization, user, session }, "organization_created", "organization", organizationId);
            return organizationView(organization, member);
        });
    } catch (error) {
        if (duplicate(error) && error.keyPattern?.slug) throw conflict("That workspace slug is unavailable.");
        throw error;
    }
}

export const getWorkspace = async (userId, organizationId) => {
    const { organization, member } = await readTenant(userId, organizationId);
    const counts = {
        projects: await Project.countDocuments({ organizationId, status: "active" }),
        members: await Membership.countDocuments({ organizationId })
    };
    if (can(member.role, "people")) {
        counts.pendingInvitations = await Invitation.countDocuments({ organizationId, expiresAt: { $gt: new Date() } });
    }
    const transfer = organization.type === "team" && await Transfer.findOne({
        organizationId, expiresAt: { $gt: new Date() },
        $or: [{ fromUserId: userId }, { toUserId: userId }]
    }).lean();

    return {
        ...organizationView(organization, member), counts,
        transfer: transfer ? { incoming: transfer.toUserId === userId, expiresAt: transfer.expiresAt } : null
    };
};

export async function updateWorkspace(auth, id, data) {
    try {
        return await writeTenant(auth, id, "settings", async context => {
            if (data.slug && context.member.role !== "owner") throw forbidden();
            if (data.slug && context.organization.type === "personal") throw conflict("Personal workspace slugs are fixed.");
            context.organization.set(data);
            await context.organization.save({ session: context.session });
            await writeAudit(context, "organization_updated", "organization", id);
            return organizationView(context.organization, context.member);
        });
    } catch (error) {
        if (duplicate(error) && error.keyPattern?.slug) throw conflict("That workspace slug is unavailable.");
        throw error;
    }
}

export const workspaceLifecycle = (auth, id, archive) => writeTenant(auth, id, "lifecycle", async context => {
    const { organization, session } = context;
    const next = archive ? "archived" : "active";
    if (organization.status === next) return organizationView(organization, context.member);

    organization.status = next;
    organization.archivedAt = archive ? new Date() : null;
    if (archive) organization.oauthEpoch = (organization.oauthEpoch ?? 0) + 1;
    await organization.save({ session });
    if (archive) {
        await Invitation.deleteMany({ organizationId: id }, { session });
        await Transfer.deleteOne({ organizationId: id }, { session });
    }
    await writeAudit(context, archive ? "organization_archived" : "organization_restored", "organization", id);
    return organizationView(organization, context.member);
}, { archived: true, terms: false });

export async function listMembers(userId, organizationId, { after, q }) {
    const { member } = await readTenant(userId, organizationId);
    const search = q ? prefix(q) : null;
    const rows = await Membership.aggregate([
        { $match: { organizationId, ...(after ? { memberId: { $gt: after } } : {}) } },
        { $sort: { memberId: 1 } },
        { $lookup: { from: User.collection.name, localField: "userId", foreignField: "userId",
            pipeline: [{ $project: { _id: 0, name: 1, username: 1, status: 1, emailVerified: 1 } }], as: "account" } },
        { $unwind: "$account" },
        ...(search ? [{ $match: { $or: [{ "account.name": search }, { "account.username": search }] } }] : []),
        { $limit: pageSize + 1 },
        { $project: { _id: 0, memberId: 1, userId: 1, role: 1, joinedAt: 1, account: 1 } }
    ]);

    return page(rows.map(row => ({
        memberId: row.memberId, name: row.account.name, username: row.account.username ?? null,
        role: row.role, joinedAt: row.joinedAt, current: row.userId === userId,
        status: row.account.status === "active" && row.account.emailVerified ? "active" : "restricted",
        manageable: row.userId !== userId && canManageRole(member.role, row.role)
    })), "memberId");
}

const cancelMemberProofs = async (organizationId, userId, session) => {
    await Invitation.deleteMany({ organizationId, invitedBy: userId }, { session });
    await Transfer.deleteOne({ organizationId, $or: [{ fromUserId: userId }, { toUserId: userId }] }, { session });
};

export const changeMember = (auth, organizationId, memberId, role) =>
    writeTenant(auth, organizationId, "people", async context => {
        const { user, session, member } = context;
        const target = await Membership.findOne({ organizationId, memberId }).session(session);
        if (!target) throw unavailable();
        if (target.userId === user.userId || !canManageRole(member.role, target.role) ||
            (role && !canManageRole(member.role, role))) throw forbidden();

        if (role && target.role === role) return;
        if (role) {
            target.role = role;
            await target.save({ session });
        } else {
            await target.deleteOne({ session });
        }
        await cancelMemberProofs(organizationId, target.userId, session);
        await writeAudit(context, role ? "membership_role_changed" : "membership_removed", "membership", memberId, role);
    });

export const leaveWorkspace = (auth, organizationId) => writeTenant(auth, organizationId, "read", async context => {
    const { user, session, member } = context;
    if (member.role === "owner") throw conflict("Transfer team ownership before leaving.");
    await member.deleteOne({ session });
    await cancelMemberProofs(organizationId, user.userId, session);
    await writeAudit(context, "membership_left", "membership", member.memberId);
}, { archived: true, terms: false });

export const startTransfer = (auth, organizationId, memberId) => writeTenant(auth, organizationId, "ownership", async context => {
    const { user, session, organization } = context;
    if (organization.type !== "team") throw conflict("Personal workspace ownership cannot be transferred.");
    const target = await Membership.findOne({ organizationId, memberId, role: { $ne: "owner" } }).session(session);
    if (!target || !await User.exists({ ...eligibleAccount, userId: target.userId }).session(session)) throw unavailable();
    const existing = await Transfer.findOne({ organizationId, expiresAt: { $gt: new Date() } }).session(session);
    if (existing) throw conflict("Cancel the existing transfer before starting a new one.");

    await Transfer.updateOne({ organizationId }, { $set: {
        fromUserId: user.userId, toUserId: target.userId, expiresAt: new Date(Date.now() + 86400000)
    } }, { upsert: true, session });
    await writeAudit(context, "ownership_requested", "organization", organizationId);
}, { archived: true, terms: false });

export const cancelTransfer = (auth, organizationId) => writeTenant(auth, organizationId, "read", async context => {
    const { user, session } = context;
    const result = await Transfer.deleteOne({ organizationId,
        $or: [{ fromUserId: user.userId }, { toUserId: user.userId }] }, { session });
    if (!result.deletedCount) throw unavailable();
    await writeAudit(context, "ownership_canceled", "organization", organizationId);
}, { archived: true, terms: false });

export const acceptTransfer = (auth, organizationId) => writeTenant(auth, organizationId, "read", async context => {
    const { user, organization, member, session } = context;
    const pending = await Transfer.findOne({
        organizationId, fromUserId: organization.ownerId, toUserId: user.userId, expiresAt: { $gt: new Date() }
    }).session(session);
    if (!pending || member.role === "owner" || organization.type !== "team") throw unavailable();
    const oldOwner = await Membership.findOne({ organizationId, userId: organization.ownerId, role: "owner" }).session(session);
    if (!oldOwner) throw unavailable();

    oldOwner.role = "admin";
    await oldOwner.save({ session });
    member.role = "owner";
    await member.save({ session });
    organization.ownerId = user.userId;
    await organization.save({ session });
    await pending.deleteOne({ session });
    await Invitation.deleteMany({ organizationId, invitedBy: oldOwner.userId }, { session });
    await writeAudit(context, "ownership_transferred", "organization", organizationId);
}, { archived: true });

const projectView = value => ({
    projectId: value.projectId, organizationId: value.organizationId, name: value.name, slug: value.slug,
    description: value.description, status: value.status, createdAt: value.createdAt,
    updatedAt: value.updatedAt, archivedAt: value.archivedAt ?? null
});

export async function listProjects(userId, organizationId, { after, q }) {
    await readTenant(userId, organizationId);
    const search = q ? { $or: [{ name: prefix(q) }, { slug: prefix(q) }] } : {};
    const items = await Project.find({ organizationId, ...search, ...(after ? { projectId: { $gt: after } } : {}) })
        .sort({ projectId: 1 }).limit(pageSize + 1).lean();
    return page(items.map(projectView), "projectId");
}

export async function getProject(userId, organizationId, projectId) {
    await readTenant(userId, organizationId);
    const project = await Project.findOne({ organizationId, projectId }).lean();
    if (!project) throw unavailable();
    return projectView(project);
}

export async function saveProject(auth, organizationId, projectId, data) {
    try {
        return await writeTenant(auth, organizationId, "projects", async context => {
            const { session, user } = context;
            let project;
            if (projectId) {
                project = await Project.findOne({ organizationId, projectId }).session(session);
                if (!project) throw unavailable();
                if (project.status !== "active") throw conflict("Restore this project before editing it.");
                project.set(data);
            } else {
                if (await Project.countDocuments({ organizationId }).session(session) >= developerConfig.maxProjects) {
                    throw conflict("This workspace has reached its project limit.");
                }
                project = new Project({ ...data, projectId: randomUUID(), organizationId, createdBy: user.userId });
            }
            await project.save({ session });
            await writeAudit(context, projectId ? "project_updated" : "project_created", "project", project.projectId);
            return projectView(project);
        });
    } catch (error) {
        if (duplicate(error) && error.keyPattern?.slug) throw conflict("That project slug is already used in this workspace.");
        throw error;
    }
}

export const projectLifecycle = (auth, organizationId, projectId, archive) =>
    writeTenant(auth, organizationId, "projectLifecycle", async context => {
        const { session } = context;
        const project = await Project.findOne({ organizationId, projectId }).session(session);
        if (!project) throw unavailable();
        const next = archive ? "archived" : "active";
        if (project.status !== next) {
            project.status = next;
            project.archivedAt = archive ? new Date() : null;
            if (archive) project.oauthEpoch = (project.oauthEpoch ?? 0) + 1;
            await project.save({ session });
            await writeAudit(context, archive ? "project_archived" : "project_restored", "project", projectId);
        }
        return projectView(project);
    });

export async function listActivity(userId, organizationId, { after, type, projectId, applicationId }) {
    await readTenant(userId, organizationId, "activity");
    const filter = { organizationId, expiresAt: { $gt: new Date() } };
    if (applicationId) {
        filter.resourceType = "application";
        filter.resourceId = applicationId;
    } else if (projectId) {
        if (!await Project.exists({ organizationId, projectId })) throw unavailable();
        filter.resourceType = "project";
        filter.resourceId = projectId;
    } else if (type) filter.resourceType = type;
    if (after) {
        const anchor = await AuditEvent.findOne({ ...filter, eventId: after }).select("at").lean();
        if (!anchor) throw unavailable();
        filter.$or = [{ at: { $lt: anchor.at } }, { at: anchor.at, eventId: { $lt: after } }];
    }
    const rows = await AuditEvent.find(filter).sort({ at: -1, eventId: -1 }).limit(pageSize + 1).lean();
    return page(rows.map(row => ({
        eventId: row.eventId, actorId: row.actorId, action: row.action, resourceType: row.resourceType,
        resourceId: row.resourceId, role: row.role ?? null, at: row.at
    })), "eventId");
}

export async function cleanupDeveloperAccount(user, session) {
    const owned = await Organization.find({ ownerId: user.userId }).session(session);
    if (owned.some(item => item.type === "team")) {
        throw conflict("Transfer ownership of every team organization before deleting your account.");
    }
    if (owned.some(item => item.status !== "archived")) {
        throw conflict("Archive your personal workspace before deleting your account.");
    }

    const personalIds = owned.map(item => item.organizationId);
    const memberships = await Membership.find({ userId: user.userId }).session(session);
    const teamIds = memberships.filter(item => item.role !== "owner").map(item => item.organizationId).sort();
    for (const organizationId of teamIds) {
        const organization = await Organization.findOneAndUpdate({ organizationId }, { $inc: { revision: 1 } },
            { session, timestamps: false });
        if (organization) {
            const member = memberships.find(row => row.organizationId === organizationId);
            await writeAudit({ user, organization, session }, "membership_account_deleted", "membership", member.memberId);
        }
    }

    await deletePersonalApplications(personalIds, session);
    await Project.deleteMany({ organizationId: { $in: personalIds } }, { session });
    await AuditEvent.deleteMany({ organizationId: { $in: personalIds } }, { session });
    await Membership.deleteMany({ $or: [{ userId: user.userId }, { organizationId: { $in: personalIds } }] }, { session });
    await Transfer.deleteMany({ $or: [{ fromUserId: user.userId }, { toUserId: user.userId }] }, { session });
    await Invitation.deleteMany({ $or: [
        { invitedBy: user.userId }, { email: user.email }, { organizationId: { $in: personalIds } }
    ] }, { session });
    await Organization.deleteMany({ organizationId: { $in: personalIds }, ownerId: user.userId }, { session });
}
