async function request(path, { method = "GET", data, csrfToken, signal } = {}) {
    let response;
    try {
        response = await fetch(`/api/v1/auth${path}`, {
            method,
            body: data ? JSON.stringify(data) : undefined,
            headers: {
                ...(data ? { "Content-Type": "application/json", "X-Identra-Request": "1" } : {}),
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

    const result = await response.json().catch(() => null);
    if (!response.ok || !result?.success) {
        const retryAfter = Number(response.headers.get("Retry-After")) || 0;
        const message = response.status === 429
            ? `Too many sign-in attempts. Try again in ${Math.max(1, retryAfter)} seconds.`
            : response.status >= 500 || !result ? "Identra is temporarily unavailable. Please try again."
                : result.message;
        throw Object.assign(new Error(message), { status: response.status, retryAfter });
    }
    return result.data;
}

export const sessionApi = {
    login: data => request("/login", { method: "POST", data }),
    me: signal => request("/me", { signal }),
    list: signal => request("/sessions", { signal }),
    change: (path, csrfToken, method = "POST") => request(path, { method, csrfToken })
};
