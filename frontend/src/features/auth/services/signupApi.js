class ApiError extends Error {
    constructor(message, status, fields = [], retryAt = 0) {
        super(message);
        this.status = status;
        this.fields = fields;
        this.retryAt = retryAt;
    }
}

async function request(path, body, signal) {
    let response;
    try {
        response = await fetch(`/api/v1/auth${path}`, {
            method: body ? "POST" : "GET",
            headers: body ? { "Content-Type": "application/json" } : undefined,
            body: body ? JSON.stringify(body) : undefined,
            credentials: "omit",
            cache: "no-store",
            redirect: "error",
            signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(45_000)]) : AbortSignal.timeout(45_000)
        });
    } catch (error) {
        if (signal?.aborted) throw error;

        throw new ApiError(error.name === "TimeoutError"
            ? "Identra is taking longer than expected. Please try again."
            : "We couldn’t connect to Identra. Check your connection and try again.", 0);
    }

    const result = await response.json().catch(() => null);
    if (response.ok && result?.success) return result.data;

    const retryHeader = response.headers.get("Retry-After");
    const retryAt = retryHeader && /^\d+$/.test(retryHeader)
        ? Date.now() + Number(retryHeader) * 1000
        : Date.parse(retryHeader) || Date.now() + 60_000;

    if (response.status === 429) {
        throw new ApiError("Too many requests. Please wait before trying again.", 429, [], retryAt);
    }
    if (response.status === 409) {
        throw new ApiError("We couldn’t create an account with this email. You can verify a different email address.", 409);
    }
    if (response.status >= 500 || !result) {
        throw new ApiError("Identra is temporarily unavailable. Please try again shortly.", response.status);
    }

    throw new ApiError(result.message || "We couldn’t complete that request.", response.status, result.errors);
}

export const signupApi = {
    legal: signal => request("/legal", undefined, signal),
    send: (email, resend) => request(resend ? "/signup/resend-otp" : "/signup/send-otp", { email }),
    verify: (email, otp) => request("/signup/verify-otp", { email, otp }),
    register: data => request("/register", data)
};
