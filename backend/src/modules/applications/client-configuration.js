import { authTransaction } from "../sessions/session.service.js";
import { Organization, Project } from "../developer/developer.model.js";
import { Application } from "./application.model.js";
import { configurationError, protocolFor } from "./application-policy.js";
import { openSecret } from "./application-secret.js";
import { activeCredential } from "./application.service.js";

const clientIdPattern = /^idc_(?:dev|prod)_[A-Za-z0-9_-]{32}$/;

export async function resolveClientConfiguration(clientId) {
    if (typeof clientId !== "string" || !clientIdPattern.test(clientId)) return null;
    return authTransaction(async session => {
        const app = await Application.findOne({ clientId, status: "active" }).select("+credential.sealed").session(session);
        if (!app || configurationError(app, true)) return null;
        const { organizationId, projectId } = app;
        if (!await Organization.exists({ organizationId, status: "active" }).session(session)) return null;
        if (!await Project.exists({ organizationId, projectId, status: "active" }).session(session)) return null;

        const protocol = protocolFor(app);
        const confidential = protocol.clientType === "confidential";
        if (confidential && !activeCredential(app.credential)) return null;

        return {
            applicationId: app.applicationId, organizationId, projectId, environment: app.environment,
            configurationVersion: app.configurationVersion, allowedScopes: [...app.allowedScopes],
            allowedOrigins: [...app.allowedOrigins], pkce: protocol.pkce, clientType: protocol.clientType,
            metadata: {
                client_id: app.clientId,
                client_name: app.name,
                application_type: app.applicationType === "native" ? "native" : "web",
                grant_types: protocol.grantTypes,
                response_types: protocol.responseTypes,
                token_endpoint_auth_method: protocol.tokenEndpointAuthMethod,
                redirect_uris: [...app.redirectUris],
                post_logout_redirect_uris: [...app.postLogoutRedirectUris],
                ...(confidential ? {
                    client_secret: openSecret(app),
                    client_secret_expires_at: app.credential.expiresAt ? Math.floor(app.credential.expiresAt.getTime() / 1000) : 0
                } : {})
            }
        };
    });
}
