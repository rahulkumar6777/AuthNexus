import { authTransaction } from "../sessions/session.service.js";
import { Organization, Project } from "../developer/developer.model.js";
import { Application } from "./application.model.js";
import { configurationError, protocolFor } from "./application-policy.js";
import { openSecret } from "./application-secret.js";
import { activeCredential } from "./application.service.js";

const clientIdPattern = /^idc_(?:dev|prod)_[A-Za-z0-9_-]{32}$/;

export async function resolveClientConfiguration(clientId, { secrets = true } = {}) {
    if (typeof clientId !== "string" || !clientIdPattern.test(clientId)) return null;
    return authTransaction(async session => {
        const query = Application.findOne({ clientId, status: "active" }).session(session);
        if (secrets) query.select("+credential.sealed");
        const app = await query;
        if (!app || configurationError(app, true)) return null;
        const { organizationId, projectId } = app;
        const organization = await Organization.findOne({ organizationId, status: "active" }).select("name oauthEpoch").session(session).lean();
        if (!organization) return null;
        const project = await Project.findOne({ organizationId, projectId, status: "active" }).select("oauthEpoch").session(session).lean();
        if (!project) return null;

        const protocol = protocolFor(app);
        const confidential = protocol.clientType === "confidential";
        if (confidential && !activeCredential(app.credential)) return null;

        return {
            applicationId: app.applicationId, organizationId, projectId, environment: app.environment,
            applicationType: app.applicationType, organizationName: organization.name,
            organizationEpoch: organization.oauthEpoch ?? 0, projectEpoch: project.oauthEpoch ?? 0,
            configurationVersion: app.configurationVersion, allowedScopes: [...app.allowedScopes],
            allowedOrigins: [...app.allowedOrigins], pkce: protocol.pkce, clientType: protocol.clientType,
            branding: { privacyPolicy: app.privacyPolicy, termsOfService: app.termsOfService, logoRevision: app.logoRevision },
            metadata: {
                client_id: app.clientId,
                client_name: app.name,
                application_type: app.applicationType === "native" ? "native" : "web",
                grant_types: protocol.grantTypes,
                response_types: protocol.responseTypes,
                token_endpoint_auth_method: protocol.tokenEndpointAuthMethod,
                redirect_uris: [...app.redirectUris],
                post_logout_redirect_uris: [...app.postLogoutRedirectUris],
                ...(confidential && secrets ? {
                    client_secret: openSecret(app),
                    client_secret_expires_at: app.credential.expiresAt ? Math.floor(app.credential.expiresAt.getTime() / 1000) : 0
                } : {})
            }
        };
    });
}
