import express, { Router } from "express";
import { checkCsrf, checkOrigin } from "../../middleware/session.middleware.js";
import { validate } from "../../middleware/validate.middleware.js";
import { requireRecent } from "../account/account.controller.js";
import { AccountError } from "../account/account.error.js";
import { accountLimiter } from "../account/account-limit.js";
import { validateIdentifiers } from "../developer/developer.controller.js";
import { pagination } from "../developer/developer.validator.js";
import { listActivity } from "../developer/developer.service.js";
import { scopes } from "./application-policy.js";
import * as app from "./application.service.js";
import * as logo from "./application-logo.js";
import * as schema from "./application.validator.js";

export const applicationRoutes = Router({ mergeParams: true });
const entry = Router({ mergeParams: true });
const mutation = [checkOrigin, checkCsrf, accountLimiter("application:write", 55, 28)];
const recent = [...mutation, requireRecent()];
const secret = [...recent, accountLimiter("application:credentials", 20, 8)];
const picture = [...mutation, accountLimiter("application:logo", 15, 5)];

const projectIds = ({ params }) => ({ organizationId: params.organizationId, projectId: params.projectId });
const ids = req => ({ ...projectIds(req), applicationId: req.params.applicationId });
const answer = (res, data, status = 200) => res.status(status).json({ success: true, ...(data === undefined ? {} : { data }) });
const pageQuery = (req, querySchema) => {
    const result = querySchema.safeParse(req.query);
    if (!result.success) throw new AccountError(400, "Invalid search or page.");
    return result.data;
};

export const scopeRegistry = (req, res) => answer(res, scopes);

applicationRoutes.use(validateIdentifiers);
applicationRoutes.get("/", async (req, res) =>
    answer(res, await app.listApplications(req.auth.userId, projectIds(req), pageQuery(req, pagination))));
applicationRoutes.post("/", ...mutation, validate(schema.create), async (req, res) =>
    answer(res, await app.createApplication(res.locals.auth, projectIds(req), req.validatedBody), 201));
applicationRoutes.use("/:applicationId", entry);

entry.use(validateIdentifiers);
entry.get("/", async (req, res) => answer(res, await app.getApplication(req.auth.userId, ids(req))));
entry.patch("/branding", ...mutation, validate(schema.branding), async (req, res) =>
    answer(res, await app.updateApplication(res.locals.auth, ids(req), req.validatedBody, true)));
entry.patch("/configuration", ...recent, validate(schema.configuration), async (req, res) =>
    answer(res, await app.updateApplication(res.locals.auth, ids(req), req.validatedBody)));

for (const action of ["enable", "disable", "archive", "restore"]) {
    entry.post(`/${action}`, ...recent, validate(schema.lifecycle(action)), async (req, res) =>
        answer(res, await app.setApplicationStatus(res.locals.auth, ids(req), action)));
}

entry.get("/credentials", async (req, res) => answer(res, await app.credentialsFor(req.auth.userId, ids(req))));
entry.post("/credentials", ...secret, validate(schema.issue), async (req, res) =>
    answer(res, await app.changeCredential(res.locals.auth, ids(req), "generate", req.validatedBody), 201));
entry.post("/credentials/rotate", ...secret, validate(schema.rotation), async (req, res) =>
    answer(res, await app.changeCredential(res.locals.auth, ids(req), "rotate", req.validatedBody), 201));
entry.delete("/credentials/:credentialId", validateIdentifiers, ...secret, validate(schema.lifecycle("revoke")), async (req, res) =>
    answer(res, await app.changeCredential(res.locals.auth, ids(req), "revoke", { credentialId: req.params.credentialId })));

entry.get("/logo/:revision", validateIdentifiers, async (req, res) =>
    res.type("image/webp").send(await logo.readLogo(req.auth.userId, ids(req), req.params.revision)));
entry.post("/logo", ...picture, express.raw({ type: "application/octet-stream", limit: "2mb", inflate: false }), async (req, res) => {
    await logo.uploadLogo(res.locals.auth, ids(req), req.body);
    return answer(res);
});
entry.delete("/logo", ...picture, async (req, res) => {
    await logo.removeLogo(res.locals.auth, ids(req));
    return answer(res);
});

entry.get("/activity", async (req, res) => {
    await app.readApplication(req.auth.userId, ids(req), "activity");
    const page = pageQuery(req, pagination.pick({ after: true }));
    return answer(res, await listActivity(req.auth.userId, req.params.organizationId, { ...page, applicationId: req.params.applicationId }));
});
