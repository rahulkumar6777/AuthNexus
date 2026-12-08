async function request(path, { method = "GET", data, csrfToken, signal, raw, download, scope = "auth" } = {}) {
    let response;
    try {
        response = await fetch(`/api/v1/${scope}${path}`, {
            method,
            body: raw ?? (data ? JSON.stringify(data) : undefined),
            headers: {
                ...(data ? { "Content-Type": "application/json", "X-Identra-Request": "1" } : {}),
                ...(raw ? { "Content-Type": "application/octet-stream" } : {}),
                ...(csrfToken ? { "X-CSRF-Token": csrfToken } : {})
            },
            credentials: "same-origin",
            cache: "no-store",
            redirect: "error",
            signal: signal
                ? AbortSignal.any([signal, AbortSignal.timeout(20000)])
                : AbortSignal.timeout(20000)
        });
    } catch {
        throw new Error("We couldn’t connect to Identra. Please try again.");
    }

    if (response.ok && download) return response.blob();
    const result = await response.json().catch(() => null);
    if (!response.ok || !result?.success) {
        const retryAfter = Number(response.headers.get("Retry-After")) || 0;
        const message = response.status === 429
            ? retryAfter ? `Too many requests. Try again in ${retryAfter} seconds.` : "Too many requests. Try again later."
            : !result ? "Identra is temporarily unavailable. Please try again."
                : result.message;
        throw Object.assign(new Error(message), { status: response.status, retryAfter, code: result?.code,
            fields: result?.errors, methods: result?.methods });
    }
    return result.data;
}

export const sessionApi = {
    login: data => request("/login", { method: "POST", data }),
    verifyFactor: data => request("/mfa/verify", { method: "POST", data }),
    passkeyOptions: data => request("/mfa/passkey/options", { method: "POST", data }),
    mfaConfig: () => request("/mfa/config"),
    cancelFactor: () => request("/mfa/cancel", { method: "POST", data: {} }),
    me: signal => request("/me", { signal }),
    list: signal => request("/sessions", { signal }),
    change: (path, csrfToken, method = "POST") => request(path, { method, csrfToken }),
    password: (action, data) => request(`/password/${action}`, { method: "POST", data }),
    authenticated: request,
    account: (path, options) => request(path, { ...options, scope: "account" })
};
