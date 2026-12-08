import { z } from "zod";
import { signupEmailSchema } from "../verification/verification.validator.js";
import { tokenPattern } from "../sessions/session.service.js";

export const id = z.string().regex(/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/);
const name = z.string().trim().min(2).max(80);
const slug = z.string().trim().toLowerCase().min(2).max(63).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
const description = z.string().trim().max(500);
const role = z.enum(["admin", "developer", "viewer"]);
const terms = z.string().trim().min(1).max(64);
export const onboarding = z.object({ name, termsVersion: terms.optional() }).strict();
export const acceptance = z.object({ termsVersion: terms }).strict();
export const createOrganization = z.object({ name, slug, description: description.optional(), termsVersion: terms.optional() }).strict();
export const createProject = z.object({ name, slug, description: description.optional() }).strict();
export const update = createProject.partial().refine(value => Object.keys(value).length > 0);
export const roleChange = z.object({ role }).strict();
export const invite = z.object({ email: signupEmailSchema, role }).strict();
export const inviteToken = z.object({ token: z.string().regex(tokenPattern) }).strict();
export const ownership = z.object({ memberId: id, confirmation: z.literal("TRANSFER") }).strict();
export const confirm = word => z.object({ confirmation: z.literal(word) }).strict();
export const pagination = z.object({ after: id.optional(), q: z.string().trim().max(64).default("") }).strict();
export const activityQuery = z.object({
    after: id.optional(),
    type: z.enum(["organization", "project", "membership", "invitation", "application"]).optional(),
    projectId: id.optional()
}).strict().refine(value => !value.projectId || value.type === undefined || value.type === "project");
