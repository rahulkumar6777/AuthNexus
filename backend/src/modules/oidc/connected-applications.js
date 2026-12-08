import { Router } from "express";
import { checkOrigin, checkCsrf } from "../../middleware/session.middleware.js";
import { accountLimiter } from "../account/account-limit.js";
import { requireRecent } from "../account/account.controller.js";
import { AccountError } from "../account/account.error.js";
import { Application } from "../applications/application.model.js";
import { Organization } from "../developer/developer.model.js";
import { downloadPictureBytes } from "../account/account-avatar-storage.js";
import { recordSecurityEvent } from "../security/security-event.service.js";
import { authTransaction, lockSessionAccount } from "../sessions/session.service.js";
import OidcRecord from "./oidc.model.js";
import { findSubject } from "./oidc-account.js";
import { grantPayload, usableGrant } from "./oidc-adapter.js";
import { oidcConfig } from "./oidc.config.js";

export const connectedApplications = Router();
const idPattern = /^[a-f0-9]{64}$/;
const pageSize = 24;
const missing = () => new AccountError(404, "Connected application not found.");

const queryFor = accountId => ({ accountId, kind: "Grant", revokedAt: null, expiresAt: { $gt: new Date() } });

async function ownedGrant(userId, id) {
    if (!idPattern.test(id) || !oidcConfig.keys) throw missing();
    const subject = await findSubject(userId);
    if (!subject) throw missing();
    const grant = await OidcRecord.findOne({ ...queryFor(subject), _id: id }).lean();
    if (!grant) throw missing();
    return grant;
}

async function connectionView(grant) {
    const application = await Application.findOne({ clientId: grant.clientId })
        .select("name description organizationId logoRevision privacyPolicy termsOfService environment").lean();
    const organization = application && await Organization.findOne({ organizationId: application.organizationId }).select("name").lean();
    const payload = grantPayload(grant);
    return {
        id: grant._id, name: application?.name ?? "Removed application", description: application?.description,
        publisher: organization?.name, environment: application?.environment, logo: Boolean(application?.logoRevision),
        privacyPolicy: application?.privacyPolicy, termsOfService: application?.termsOfService, grantedAt: grant.createdAt,
        permissions: (payload.openid?.scope ?? "").split(" ").filter(Boolean), active: await usableGrant(grant)
    };
}

connectedApplications.get("/", async (req, res) => {
    const cursor = req.query.after;
    if (cursor !== undefined && (typeof cursor !== "string" || !idPattern.test(cursor))) throw new AccountError(400, "Invalid cursor.");
    const subject = await findSubject(req.auth.userId);
    if (!subject || !oidcConfig.keys) return res.json({ success: true, data: { applications: [], nextCursor: null } });
    const grants = await OidcRecord.find({ ...queryFor(subject), ...(cursor ? { _id: { $lt: cursor } } : {}) })
        .sort({ _id: -1 }).limit(pageSize + 1).lean();
    const applications = await Promise.all(grants.slice(0, pageSize).map(connectionView));
    return res.json({ success: true, data: { applications, nextCursor: grants.length > pageSize ? grants[pageSize - 1]._id : null } });
});

connectedApplications.get("/:id", async (req, res) => {
    const grant = await ownedGrant(req.auth.userId, req.params.id);
    return res.json({ success: true, data: await connectionView(grant) });
});

connectedApplications.get("/:id/logo", async (req, res) => {
    const grant = await ownedGrant(req.auth.userId, req.params.id);
    const application = await Application.findOne({ clientId: grant.clientId }).select("+logo").lean();
    if (!application?.logo) throw missing();
    return res.type("image/webp").send(await downloadPictureBytes(application.logo));
});

const revoke = mode => async (req, res) => {
    const all = mode === "all";
    const id = req.params.id;
    if (!all && !idPattern.test(id)) throw missing();
    const auth = res.locals.auth;
    const subject = await findSubject(req.auth.userId);
    if (!subject) throw missing();
    await authTransaction(async session => {
        await lockSessionAccount(auth, session);
        const filter = queryFor(subject);
        if (!all) {
            const selected = await OidcRecord.findOne({ ...filter, _id: id }).select("clientId").session(session);
            if (!selected) throw missing();
            if (mode === "grant") filter._id = id;
            else filter.clientId = selected.clientId;
        }
        const changed = await OidcRecord.updateMany(filter, { $set: { revokedAt: new Date() } }, { session });
        if (!all && !changed.modifiedCount) throw missing();
        if (changed.modifiedCount) await recordSecurityEvent(all ? "oauth_access_revoked_all" : "oauth_access_revoked", {
            userId: req.auth.userId
        }, session);
    });
    return res.json({ success: true, message: all ? "Third-party access removed." : "Application access removed." });
};

const mutation = [checkOrigin, checkCsrf, requireRecent(), accountLimiter("connected-applications", 20, 10)];
connectedApplications.post("/revoke-all", ...mutation, revoke("all"));
connectedApplications.delete("/:id", ...mutation, revoke("client"));
connectedApplications.delete("/:id/grant", ...mutation, revoke("grant"));
