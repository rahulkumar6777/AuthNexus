import { randomUUID } from "node:crypto";
import { accountConfig } from "../../config/account.js";
import { sessionConfig } from "../../config/session.js";
import { generateToken, hashToken } from "../../utils/token.js";
import User from "../users/user.model.js";
import { authTransaction, eligibleAccount, lockSessionAccount } from "../sessions/session.service.js";
import { sendMail } from "../mail/mail.service.js";
import { AccountError } from "../account/account.error.js";
import { withinAccountLimit } from "../account/account-limit.js";
import { developerConfig } from "./developer.config.js";
import { Invitation, Membership, Organization } from "./developer.model.js";
import { canManageRole, conflict, forbidden, readTenant, requireDeveloperTerms, unavailable, writeAudit, writeTenant } from "./developer-access.js";

const fresh = () => ({ expiresAt: { $gt: new Date() } });
const safeInvitation = value => ({
    invitationId: value.invitationId, email: value.email, role: value.role, sentAt: value.sentAt, expiresAt: value.expiresAt
});

export async function listInvitations(userId, organizationId) {
    await readTenant(userId, organizationId, "people");
    const values = await Invitation.find({ organizationId, ...fresh() }).sort({ sentAt: -1 })
        .limit(developerConfig.maxPendingInvites).lean();
    return values.map(safeInvitation);
}

let mailInFlight = 0;

async function sendInvitation(value, name, token) {
    if (mailInFlight >= 4) return false;
    mailInFlight += 1;
    const link = new URL("/invitation", sessionConfig.origin);
    link.hash = new URLSearchParams({ token }).toString();
    const safeLink = link.href.replaceAll("&", "&amp;").replaceAll('"', "&quot;");
    try {
        return await sendMail(value.email, {
            subject: "Your Identra workspace invitation",
            text: `You’re invited to join ${name} as ${value.role}. Sign in with this verified email and accept the invitation:\n${link.href}\n\nIf you weren’t expecting this invitation, you can ignore this email.`,
            html: `<div style="font-family:Arial,sans-serif;color:#1c553a"><h1>Join an Identra workspace</h1><p>Sign in with the email address receiving this invitation, then choose whether to join.</p><p><a href="${safeLink}">Review invitation</a></p><p>If this was unexpected, you can ignore this email.</p></div>`
        });
    } finally {
        mailInFlight -= 1;
    }
}

export async function sendWorkspaceInvitation(auth, organizationId, data, invitationId) {
    const { organization, member } = await readTenant(auth.record.userId, organizationId, "people");
    requireDeveloperTerms(auth.user);
    if (organization.type !== "team" || organization.status !== "active") throw unavailable();
    const preflight = invitationId
        ? await Invitation.findOne({ organizationId, invitationId, ...fresh() }).lean() : data;
    if (!preflight) throw unavailable();
    if (!canManageRole(member.role, preflight.role)) throw forbidden();

    if (!await withinAccountLimit("developer:invite:workspace", organizationId, 30, 3600000) ||
        !await withinAccountLimit("developer:invite:recipient", preflight.email, 5, 3600000)) {
        throw new AccountError(429, "Too many invitations. Try again later.");
    }

    const token = generateToken();
    const result = await writeTenant(auth, organizationId, "people", async context => {
        const { member, user, session, organization } = context;
        if (organization.type !== "team") throw unavailable();
        const existing = await Invitation.findOne({
            organizationId, ...(invitationId ? { invitationId, ...fresh() } : { email: data.email })
        }).session(session);
        if (invitationId && !existing) throw unavailable();

        const fields = invitationId ? { email: existing.email, role: existing.role } : data;
        if (!canManageRole(member.role, fields.role)) throw forbidden();
        if (existing && !invitationId && existing.expiresAt > new Date()) {
            throw conflict("An invitation is already pending. Use Resend to send a replacement.");
        }
        if (existing && Date.now() - existing.sentAt < accountConfig.cooldownMs) {
            throw new AccountError(429, "Wait a minute before resending.");
        }

        const target = await User.findOne({ email: fields.email }).select("userId").session(session);
        if (target && await Membership.exists({ organizationId, userId: target.userId }).session(session)) {
            throw conflict("This account is already a member.");
        }
        if (!invitationId && await Invitation.countDocuments({ organizationId, ...fresh() }).session(session) >= developerConfig.maxPendingInvites) {
            throw conflict("This workspace has reached its pending invitation limit.");
        }
        const invitation = existing ?? new Invitation({ invitationId: randomUUID(), organizationId });
        invitation.set({
            ...fields, invitedBy: user.userId, tokenHash: hashToken(token), sentAt: new Date(),
            expiresAt: new Date(Date.now() + developerConfig.inviteMs)
        });
        await invitation.save({ session });
        await writeAudit(context, invitationId ? "invitation_resent" : "invitation_created", "invitation", invitation.invitationId, invitation.role);
        return { invitation: safeInvitation(invitation), name: organization.name };
    });

    const delivered = await sendInvitation(result.invitation, result.name, token);
    return { ...result.invitation, delivered };
}

export const cancelInvitation = (auth, organizationId, invitationId) =>
    writeTenant(auth, organizationId, "people", async context => {
        const { session, member } = context;
        const invitation = await Invitation.findOne({ organizationId, invitationId }).session(session);
        if (!invitation) throw unavailable();
        if (!canManageRole(member.role, invitation.role)) throw forbidden();
        await invitation.deleteOne({ session });
        await writeAudit(context, "invitation_canceled", "invitation", invitationId);
    });

async function validateInviter(invitation, session) {
    const inviter = await Membership.findOne({
        organizationId: invitation.organizationId, userId: invitation.invitedBy
    }).session(session ?? null);
    if (!inviter || !canManageRole(inviter.role, invitation.role)) throw unavailable();
    const filter = { ...eligibleAccount, userId: invitation.invitedBy };
    const eligible = session
        ? (await User.updateOne(filter, { $inc: { authRevision: 1 } }, { session })).matchedCount
        : await User.exists(filter);
    if (!eligible) throw unavailable();
}

const invitationQuery = (email, token) => ({ email, tokenHash: hashToken(token), ...fresh() });

export async function previewInvitation(user, token) {
    const invitation = await Invitation.findOne(invitationQuery(user.email, token)).lean();
    if (!invitation) throw unavailable();
    const organization = await Organization.findOne({ organizationId: invitation.organizationId, type: "team", status: "active" }).lean();
    if (!organization) throw unavailable();
    await validateInviter(invitation);
    return { name: organization.name, organizationId: organization.organizationId, role: invitation.role, expiresAt: invitation.expiresAt };
}

export const acceptInvitation = (auth, token) => authTransaction(async session => {
    const user = await lockSessionAccount(auth, session);
    requireDeveloperTerms(user);
    const invitation = await Invitation.findOne(invitationQuery(user.email, token)).session(session);
    if (!invitation) throw unavailable();
    const { organizationId } = invitation;
    const organization = await Organization.findOneAndUpdate({ organizationId, type: "team", status: "active" },
        { $inc: { revision: 1 } }, { session, timestamps: false, returnDocument: "after" });
    if (!organization) throw unavailable();

    // Recheck the invitation and inviter after taking the workspace write lock.
    const valid = await Invitation.findOne({ ...invitationQuery(user.email, token), organizationId }).session(session);
    if (!valid) throw unavailable();
    await validateInviter(valid, session);
    if (await Membership.exists({ organizationId, userId: user.userId }).session(session)) {
        throw conflict("You’re already a member of this workspace.");
    }
    if (await Membership.countDocuments({ userId: user.userId }).session(session) >= developerConfig.maxMemberships ||
        await Membership.countDocuments({ organizationId }).session(session) >= developerConfig.maxMembers) {
        throw conflict("The workspace or account has reached its membership limit.");
    }

    await new Membership({ organizationId, userId: user.userId, memberId: randomUUID(), role: valid.role }).save({ session });
    const consumed = await Invitation.deleteOne({ invitationId: valid.invitationId, ...fresh() }, { session });
    if (!consumed.deletedCount) throw unavailable();
    await writeAudit({ organization, user, session }, "invitation_accepted", "invitation", valid.invitationId, valid.role);
    return { organizationId };
});
