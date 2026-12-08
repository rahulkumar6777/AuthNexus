export const validInteractionId = value => /^[A-Za-z0-9_-]{16,96}$/.test(value ?? "");

export function oidcContinuation(search) {
    const params = new URLSearchParams(search);
    const uid = params.get("oidc");
    return validInteractionId(uid) ? { uid, fresh: params.get("fresh") === "1" } : null;
}
