import { randomBytes, randomUUID } from "node:crypto";
import { AccountError } from "../account/account.error.js";
import User from "../users/user.model.js";
import { eligibleAccount } from "../sessions/session.service.js";
import { notifySecurityEvent } from "../security/security-event.service.js";
import { can, conflict, readTenant, unavailable, writeAudit, writeTenant } from "../developer/developer-access.js";
import { Project } from "../developer/developer.model.js";
import { schedulePictureCleanup } from "../account/account-avatar-storage.js";
import { Application, ClientId } from "./application.model.js";
import { configurationError, protocolFor } from "./application-policy.js";
import { issueSecret } from "./application-secret.js";

const basePath = app => `/api/v1/organizations/${app.organizationId}/projects/${app.projectId}/applications/${app.applicationId}`;
const windowDays = 86400000;
const pageSize = 25;
const workspaceLimit = 100;
const projectLimit = 50;
const lifecycleEvents = {
    enable: "application_enabled", disable: "application_disabled",
    archive: "application_archived", restore: "application_restored"
};
const credentialEvents = {
    generate: "application_secret_generated", rotate: "application_secret_rotated", revoke: "application_secret_revoked"
};

export const activeCredential = (credential, now = Date.now()) => Boolean(credential && !credential.revokedAt &&
    (!credential.expiresAt || new Date(credential.expiresAt).getTime() > now));

const credentialView = credential => credential ? {
    credentialId: credential.credentialId, label: `•••• ${credential.credentialId.slice(-8)}`,
    createdAt: credential.createdAt, expiresAt: credential.expiresAt ?? null, revokedAt: credential.revokedAt ?? null,
    status: credential.revokedAt ? "revoked" : activeCredential(credential) ? "active" : "expired"
} : null;

const summary = app => ({
    applicationId: app.applicationId, clientId: app.clientId, name: app.name, applicationType: app.applicationType,
    environment: app.environment, status: app.status, updatedAt: app.updatedAt
});

const detail = (app, project, tenant) => ({
    ...summary(app), ...protocolFor(app), description: app.description, homepage: app.homepage ?? "",
    privacyPolicy: app.privacyPolicy ?? "", termsOfService: app.termsOfService ?? "", supportEmail: app.supportEmail ?? "",
    logoUrl: app.logoRevision ? `${basePath(app)}/logo/${app.logoRevision}` : null,
    redirectUris: app.redirectUris, postLogoutRedirectUris: app.postLogoutRedirectUris, allowedOrigins: app.allowedOrigins,
    allowedScopes: app.allowedScopes, refreshTokens: app.refreshTokens,
    configurationVersion: app.configurationVersion, createdAt: app.createdAt,
    disabledAt: app.disabledAt ?? null, archivedAt: app.archivedAt ?? null,
    projectName: project.name, parentActive: project.status === "active" && tenant.organization.status === "active"
});

async function findProject({ organizationId, projectId }, session) {
    const project = await Project.findOne({ organizationId, projectId }).session(session ?? null).lean();
    if (!project) throw unavailable();
    return project;
}

const activeProject = project => {
    if (project.status !== "active") throw conflict("This project is archived.");
};

async function findApplication(ids, session) {
    const app = await Application.findOne(ids).select("+logo").session(session ?? null);
    if (!app) throw unavailable();
    return app;
}

export async function readApplication(userId, ids, permission = "application.read") {
    const tenant = await readTenant(userId, ids.organizationId, permission);
    const project = await findProject(ids);
    const app = await findApplication(ids);
    return { ...tenant, project, app };
}

export const getApplication = async (userId, ids) => {
    const result = await readApplication(userId, ids);
    return detail(result.app, result.project, result);
};

export async function listApplications(userId, ids, { after, q }) {
    await readTenant(userId, ids.organizationId, "application.read");
    await findProject(ids);
    const filter = { ...ids };
    if (after) filter.applicationId = { $gt: after };
    if (q) filter.name = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
    const rows = await Application.find(filter).sort({ applicationId: 1 }).limit(pageSize + 1).lean();
    return { items: rows.slice(0, pageSize).map(summary), nextCursor: rows.length > pageSize ? rows[pageSize - 1].applicationId : null };
}

function checkConfiguration(application, ready) {
    const error = configurationError(application, ready);
    if (error) throw new AccountError(400, error);
}

export const createApplication = (auth, ids, data) => writeTenant(auth, ids.organizationId, "application.create", async context => {
    const { user, session } = context;
    const project = await findProject(ids, session);
    activeProject(project);
    const total = await Application.countDocuments({ organizationId: ids.organizationId }).session(session);
    const inProject = await Application.countDocuments(ids).session(session);
    if (total >= workspaceLimit || inProject >= projectLimit) throw conflict("This workspace or project has reached its application limit.");

    const app = new Application({
        ...ids, name: data.name, applicationType: data.applicationType, environment: data.environment,
        applicationId: randomUUID(), clientId: `idc_${data.environment === "production" ? "prod" : "dev"}_${randomBytes(24).toString("base64url")}`,
        redirectUris: data.redirectUris ?? [], allowedScopes: data.applicationType === "machine" ? [] : ["openid"],
        createdBy: user.userId, updatedBy: user.userId, disabledAt: new Date()
    });
    checkConfiguration(app);
    await new ClientId({ _id: app.clientId }).save({ session });
    await app.save({ session });
    await writeAudit(context, "application_created", "application", app.applicationId);
    return detail(app, project, context);
});

export const writeApplication = (auth, ids, permission, work, archived = false) =>
    writeTenant(auth, ids.organizationId, permission, async context => {
        const project = await findProject(ids, context.session);
        activeProject(project);
        const app = await findApplication(ids, context.session);
        if (app.status === "archived" && !archived) throw conflict("Restore this application before making changes.");
        return work(app, { ...context, project });
    });

export const noteApplicationChange = async (app, context, action) => {
    app.updatedBy = context.user.userId;
    app.configurationVersion += 1;
    await app.save({ session: context.session });
    await writeAudit(context, action, "application", app.applicationId);
};

const sameList = (first, second) => first.length === second.length && first.every((value, index) => value === second[index]);
export const updateApplication = (auth, ids, { version, ...data }, branding = false) =>
    writeApplication(auth, ids, branding ? "application.branding.update" : "application.update", async (app, context) => {
        if (app.configurationVersion !== version) throw conflict("This application changed. Reload it before saving.");
        const redirectsChanged = !branding && (!sameList(app.redirectUris, data.redirectUris) ||
            !sameList(app.postLogoutRedirectUris, data.postLogoutRedirectUris));
        const scopesChanged = !branding && !sameList(app.allowedScopes, data.allowedScopes);
        app.set(data);
        checkConfiguration(app, app.status === "active");
        await noteApplicationChange(app, context, branding ? "application_branding_updated" : "application_configuration_updated");
        if (redirectsChanged) await writeAudit(context, "application_redirects_updated", "application", app.applicationId);
        if (scopesChanged) await writeAudit(context, "application_scopes_updated", "application", app.applicationId);
        return detail(app, context.project, context);
    });

function revoke(app) {
    const current = app.credential;
    app.credential = {
        credentialId: current.credentialId, createdAt: current.createdAt,
        expiresAt: current.expiresAt, revokedAt: new Date()
    };
}

async function alertOwner(ownerId, category, applicationId) {
    try {
        const owner = await User.findOne({ ...eligibleAccount, userId: ownerId });
        if (owner) await notifySecurityEvent(owner, category, applicationId);
    } catch {
        console.warn("[SECURITY] Application credential notification unavailable");
    }
}

export async function setApplicationStatus(auth, ids, action) {
    const result = await writeApplication(auth, ids, "application.lifecycle", async (app, context) => {
        let ownerId;
        const now = new Date();
        if (action === "enable" && app.status === "disabled") {
            checkConfiguration(app, true);
            if (protocolFor(app).clientType === "confidential" && !activeCredential(app.credential)) {
                throw conflict("Generate an active client secret before enabling this application.");
            }
            app.status = "active";
            app.disabledAt = undefined;
        } else if (action === "disable" && app.status === "active") {
            app.status = "disabled";
            app.disabledAt = now;
        } else if (action === "archive" && app.status !== "archived") {
            app.status = "archived";
            app.archivedAt = now;
            if (app.credential && !app.credential.revokedAt) {
                revoke(app);
                await writeAudit(context, "application_secret_revoked", "application", app.applicationId);
                ownerId = context.organization.ownerId;
            }
        } else if (action === "restore" && app.status === "archived") {
            app.status = "disabled";
            app.disabledAt = now;
            app.archivedAt = undefined;
        } else {
            throw conflict("This lifecycle action is unavailable for the current application state.");
        }
        await noteApplicationChange(app, context, lifecycleEvents[action]);
        return { ownerId, application: detail(app, context.project, context) };
    }, action === "restore");
    if (result.ownerId) void alertOwner(result.ownerId, "application_secret_revoked", ids.applicationId);
    return result.application;
}

export async function credentialsFor(userId, ids) {
    const result = await readApplication(userId, ids, "application.read");
    return {
        clientId: result.app.clientId, clientType: protocolFor(result.app).clientType,
        credential: can(result.member.role, "application.credentials") ? credentialView(result.app.credential) : null
    };
}

export async function changeCredential(auth, ids, action, options) {
    const category = credentialEvents[action];
    const result = await writeApplication(auth, ids, "application.credentials", async (app, context) => {
        if (protocolFor(app).clientType === "public") throw conflict("Public clients do not use a client secret.");
        const current = app.credential;
        let secret;
        if (action === "revoke") {
            if (!current || current.credentialId !== options.credentialId || current.revokedAt) throw unavailable();
            revoke(app);
        } else {
            if (action === "rotate" && (!activeCredential(current) || current.credentialId !== options.previousCredentialId)) {
                throw conflict("The active secret changed. Reload credentials and try again.");
            }
            if (action === "generate" && activeCredential(current)) throw conflict("Rotate the active secret to replace it.");
            const credentialId = randomUUID();
            const material = issueSecret(app, credentialId);
            secret = material.secret;
            app.credential = {
                credentialId, createdAt: new Date(), sealed: material.sealed,
                expiresAt: options.expiresInDays ? new Date(Date.now() + options.expiresInDays * windowDays) : null
            };
        }
        await noteApplicationChange(app, context, category);
        return { ownerId: context.organization.ownerId, credential: credentialView(app.credential), secret };
    });
    void alertOwner(result.ownerId, category, ids.applicationId);
    return { credential: result.credential, ...(result.secret ? { clientSecret: result.secret } : {}) };
}

export async function deletePersonalApplications(organizationIds, session) {
    if (!organizationIds.length) return;
    const filter = { organizationId: { $in: organizationIds } };
    const apps = await Application.find(filter).select("+logo").session(session);
    for (const app of apps) await schedulePictureCleanup(app.logo, session);
    await Application.deleteMany(filter, { session });
}
