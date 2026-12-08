import { AccountError } from "../account/account.error.js";
import * as service from "./developer.service.js";
import * as invitations from "./invitation.service.js";
import { activityQuery, id, pagination } from "./developer.validator.js";

export const validateIdentifiers = (req, res, next) => {
    if (Object.values(req.params).some(value => !id.safeParse(value).success)) {
        return res.status(404).json({ success: false, message: "Workspace or resource not found." });
    }
    return next();
};

const query = (schema, input) => {
    const parsed = schema.safeParse(input);
    if (!parsed.success) throw new AccountError(400, "Invalid search or page.");
    return parsed.data;
};

const action = (message, run, status = 200) => async (req, res) => {
    const data = await run(req, res.locals.auth);
    return res.status(status).json({ success: true, message, ...(data === undefined ? {} : { data }) });
};

export const me = action("Developer Console profile", (req, auth) => service.developerIdentity(auth.user));
export const terms = action("Developer terms accepted", (req, auth) => service.acceptDeveloperTerms(auth, req.validatedBody.termsVersion));
export const onboarding = action("Personal workspace ready", (req, auth) => service.createWorkspace(auth, req.validatedBody, "personal"));
export const create = action("Organization created", (req, auth) => service.createWorkspace(auth, req.validatedBody, "team"), 201);
export const list = action("Workspaces", req => service.listOrganizations(req.auth.userId));
export const detail = action("Workspace", req => service.getWorkspace(req.auth.userId, req.params.organizationId));
export const edit = action("Workspace updated", (req, auth) => service.updateWorkspace(auth, req.params.organizationId, req.validatedBody));
export const workspaceLifecycle = archive => action("Workspace status updated",
    (req, auth) => service.workspaceLifecycle(auth, req.params.organizationId, archive));
export const members = action("Workspace members", req =>
    service.listMembers(req.auth.userId, req.params.organizationId, query(pagination, req.query)));
export const editMember = action("Member role updated", (req, auth) =>
    service.changeMember(auth, req.params.organizationId, req.params.memberId, req.validatedBody.role));
export const removeMember = action("Member removed", (req, auth) =>
    service.changeMember(auth, req.params.organizationId, req.params.memberId));
export const leave = action("Workspace left", (req, auth) => service.leaveWorkspace(auth, req.params.organizationId));
export const transfer = action("Ownership transfer requested", (req, auth) =>
    service.startTransfer(auth, req.params.organizationId, req.validatedBody.memberId));
export const acceptTransfer = action("Ownership transferred", (req, auth) =>
    service.acceptTransfer(auth, req.params.organizationId));
export const cancelTransfer = action("Ownership transfer canceled", (req, auth) =>
    service.cancelTransfer(auth, req.params.organizationId));

export const listInvitations = action("Pending invitations", req => invitations.listInvitations(req.auth.userId, req.params.organizationId));
export const invite = action("Invitation created", (req, auth) =>
    invitations.sendWorkspaceInvitation(auth, req.params.organizationId, req.validatedBody), 201);
export const resend = action("Invitation replaced", (req, auth) =>
    invitations.sendWorkspaceInvitation(auth, req.params.organizationId, null, req.params.invitationId));
export const cancelInvite = action("Invitation canceled", (req, auth) =>
    invitations.cancelInvitation(auth, req.params.organizationId, req.params.invitationId));
export const preview = action("Invitation", (req, auth) => invitations.previewInvitation(auth.user, req.validatedBody.token));
export const accept = action("Invitation accepted", (req, auth) => invitations.acceptInvitation(auth, req.validatedBody.token));

export const projects = action("Workspace projects", req =>
    service.listProjects(req.auth.userId, req.params.organizationId, query(pagination, req.query)));
export const project = action("Project", req => service.getProject(req.auth.userId, req.params.organizationId, req.params.projectId));
export const createProject = action("Project created", (req, auth) =>
    service.saveProject(auth, req.params.organizationId, null, req.validatedBody), 201);
export const editProject = action("Project updated", (req, auth) =>
    service.saveProject(auth, req.params.organizationId, req.params.projectId, req.validatedBody));
export const projectLifecycle = archive => action("Project status updated",
    (req, auth) => service.projectLifecycle(auth, req.params.organizationId, req.params.projectId, archive));
export const activity = action("Workspace activity", req =>
    service.listActivity(req.auth.userId, req.params.organizationId, query(activityQuery, req.query)));
