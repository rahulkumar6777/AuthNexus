import { Router } from "express";
import { checkCsrf, checkOrigin, requireSession } from "../../middleware/session.middleware.js";
import { validate } from "../../middleware/validate.middleware.js";
import { requireRecent } from "../account/account.controller.js";
import { accountLimiter } from "../account/account-limit.js";
import * as controller from "./developer.controller.js";
import * as schema from "./developer.validator.js";
import { applicationRoutes, scopeRegistry } from "../applications/application.routes.js";

export const developerRoutes = Router();
export const organizationRoutes = Router();
export const invitationRoutes = Router();
const mutation = [checkOrigin, checkCsrf, accountLimiter("developer:write", 80, 45)];
const sensitive = [...mutation, requireRecent()];

for (const router of [developerRoutes, organizationRoutes, invitationRoutes]) router.use(requireSession);

developerRoutes.get("/me", controller.me);
developerRoutes.get("/scopes", scopeRegistry);
developerRoutes.post("/terms", ...mutation, validate(schema.acceptance), controller.terms);
developerRoutes.post("/onboarding", ...mutation, validate(schema.onboarding), controller.onboarding);

organizationRoutes.get("/", controller.list);
organizationRoutes.post("/", ...mutation, validate(schema.createOrganization), controller.create);

const tenant = Router({ mergeParams: true });
tenant.use(controller.validateIdentifiers);
organizationRoutes.use("/:organizationId", tenant);

tenant.get("/", controller.detail);
tenant.patch("/", ...mutation, validate(schema.update), controller.edit);
tenant.post("/archive", ...sensitive, validate(schema.confirm("ARCHIVE")), controller.workspaceLifecycle(true));
tenant.post("/restore", ...sensitive, validate(schema.confirm("RESTORE")), controller.workspaceLifecycle(false));
tenant.get("/members", controller.members);
tenant.patch("/members/:memberId", controller.validateIdentifiers, ...sensitive, validate(schema.roleChange), controller.editMember);
tenant.delete("/members/:memberId", controller.validateIdentifiers, ...sensitive, controller.removeMember);
tenant.post("/leave", ...sensitive, validate(schema.confirm("LEAVE")), controller.leave);
tenant.post("/ownership/transfer", ...sensitive, validate(schema.ownership), controller.transfer);
tenant.post("/ownership/accept", ...sensitive, validate(schema.confirm("ACCEPT")), controller.acceptTransfer);
tenant.delete("/ownership/transfer", ...sensitive, controller.cancelTransfer);
tenant.get("/invitations", controller.listInvitations);
tenant.post("/invitations", ...sensitive, accountLimiter("developer:invitations", 20, 12), validate(schema.invite), controller.invite);
tenant.post("/invitations/:invitationId/resend", controller.validateIdentifiers, ...sensitive,
    accountLimiter("developer:invitations", 20, 12), controller.resend);
tenant.delete("/invitations/:invitationId", controller.validateIdentifiers, ...sensitive, controller.cancelInvite);
tenant.get("/projects", controller.projects);
tenant.post("/projects", ...mutation, validate(schema.createProject), controller.createProject);
tenant.get("/projects/:projectId", controller.validateIdentifiers, controller.project);
tenant.use("/projects/:projectId/applications", applicationRoutes);
tenant.patch("/projects/:projectId", controller.validateIdentifiers, ...mutation, validate(schema.update), controller.editProject);
tenant.post("/projects/:projectId/archive", controller.validateIdentifiers, ...sensitive,
    validate(schema.confirm("ARCHIVE")), controller.projectLifecycle(true));
tenant.post("/projects/:projectId/restore", controller.validateIdentifiers, ...sensitive,
    validate(schema.confirm("RESTORE")), controller.projectLifecycle(false));
tenant.get("/activity", controller.activity);

invitationRoutes.post("/preview", ...mutation, validate(schema.inviteToken), controller.preview);
invitationRoutes.post("/accept", ...mutation, validate(schema.inviteToken), controller.accept);
