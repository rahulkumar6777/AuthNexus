export const applicationTypes = ["web", "spa", "native", "machine"];
export const environments = ["development", "production"];
export const scopes = [
    { name: "openid", description: "A stable subject identifier for this application." },
    { name: "profile", description: "Basic profile information such as display name. Sensitive attributes require separate policy." },
    { name: "email", description: "Email address and verification status." },
    { name: "phone", description: "Phone number and verification status, when available." },
    { name: "offline_access", description: "Allow the application to request refresh tokens with the user’s consent." }
];

export const isPublicClient = type => type === "spa" || type === "native";

export function protocolFor(application) {
    const interactive = application.applicationType !== "machine";
    const publicClient = isPublicClient(application.applicationType);
    return {
        clientType: publicClient ? "public" : "confidential",
        grantTypes: interactive ? ["authorization_code", ...(application.refreshTokens ? ["refresh_token"] : [])] : ["client_credentials"],
        responseTypes: interactive ? ["code"] : [],
        tokenEndpointAuthMethod: publicClient ? "none" : "client_secret_basic",
        pkce: interactive ? "S256" : null
    };
}

const loopbackIps = new Set(["127.0.0.1", "[::1]"]);
const localHosts = new Set([...loopbackIps, "localhost"]);
const webAddress = /^(https?):\/\/([a-z0-9.-]+|\[::1\])(?::([1-9][0-9]{0,4}))?(\/[^?#]*)?(\?[^#]*)?$/;
const dnsName = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const nativeAddress = /^(?:[a-z][a-z0-9-]*\.)+[a-z][a-z0-9-]*:\/(?!\/)[^?#]+(?:\?[^#]*)?$/;
const unsafeChars = /[^\x21-\x7e]|[\\*#]|%(?![0-9a-f]{2})|%(?:0[0-9a-f]|1[0-9a-f]|7f)/i;
const redirectParams = /^(?:next|return(?:_?(?:url|to))?|redirect(?:_?(?:url|uri|to))?|continue|destination|url)$/i;

export function validAddress(value, { type = "web", environment = "production", kind = "redirect" } = {}) {
    if (unsafeChars.test(value)) return false;
    const parts = webAddress.exec(value);
    if (!parts && !(type === "native" && kind === "redirect" && nativeAddress.test(value))) return false;
    try {
        const url = new URL(value);
        const path = parts ? parts[4] ?? "/" : value.slice(value.indexOf(":") + 1).split("?")[0];
        if (url.username || url.password || /(?:^|\/)(?:\.|%2e){1,2}(?:\/|$)|%2f|%5c/i.test(path)) return false;
        if (parts) {
            const [, scheme, host, port] = parts;
            if (url.hostname !== host || (!localHosts.has(host) && !dnsName.test(host)) || Number(port) > 65535) return false;
            if (scheme === "http" && !(kind !== "branding" && (type === "native"
                ? kind === "redirect" && loopbackIps.has(host)
                : environment === "development" && localHosts.has(host)))) return false;
            if (scheme === "https" && (kind === "branding" || environment === "production" || type === "native") &&
                localHosts.has(host)) return false;
            if (kind === "origin") return value === url.origin;
        }
        if (kind === "branding") return Boolean(parts);
        return ![...url.searchParams].some(([name, target]) =>
            redirectParams.test(name) && /^(?:[a-z][a-z0-9+.-]*:|[/\\]{2})/i.test(target.trim()));
    } catch {
        return false;
    }
}

export function configurationError(application, ready = false) {
    const { applicationType: type, environment, redirectUris, postLogoutRedirectUris, allowedOrigins, allowedScopes, refreshTokens } = application;
    if (!applicationTypes.includes(type) || !environments.includes(environment)) return "Unsupported application type or environment.";
    if (type === "machine") {
        return redirectUris.length || postLogoutRedirectUris.length || allowedOrigins.length || allowedScopes.length || refreshTokens
            ? "Machine-to-machine clients use client credentials without redirects, identity scopes or refresh tokens." : "";
    }
    if (ready && !redirectUris.length) return "Register at least one redirect URI before enabling this application.";
    if (!redirectUris.every(value => validAddress(value, { type, environment }))) return "One or more redirect URIs are invalid for this application.";
    if (!postLogoutRedirectUris.every(value => validAddress(value, { type, environment, kind: "logout" }))) {
        return "One or more post-logout redirect URIs are invalid.";
    }
    if ((type !== "spa" && allowedOrigins.length) || !allowedOrigins.every(value => validAddress(value, { type, environment, kind: "origin" }))) {
        return "Only single-page applications can register exact web origins.";
    }
    if (!allowedScopes.includes("openid") || allowedScopes.some(value => !scopes.some(scope => scope.name === value))) {
        return "Interactive clients must allow openid and use scopes from the Identra registry.";
    }
    if (allowedScopes.includes("offline_access") && !refreshTokens) return "Enable refresh tokens before allowing offline_access.";
    return "";
}
