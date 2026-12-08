import { sessionApi } from "./sessionApi.js";

export const supportsPasskeys = () => globalThis.isSecureContext && typeof globalThis.PublicKeyCredential === "function";

export async function performPasskey(options, registration = false) {
    try {
        const { startAuthentication, startRegistration } = await import("@simplewebauthn/browser");
        return await (registration ? startRegistration : startAuthentication)({ optionsJSON: options });
    } catch (error) {
        if (["NotAllowedError", "AbortError", "ERROR_CEREMONY_ABORTED"].includes(error.name) || error.code === "ERROR_CEREMONY_ABORTED") {
            throw new Error("Passkey verification was canceled or timed out. Try again.", { cause: error });
        }
        throw new Error("This passkey couldn’t be used. Try again or use another method.", { cause: error });
    }
}

export async function confirmIdentity(csrfToken, currentPassword, factor) {
    let proof = factor;
    if (proof?.method === "passkey") {
        const { options, challengeId } = await sessionApi.authenticated("/mfa/step-up/options", { method: "POST", csrfToken });
        proof = { method: "passkey", challengeId, response: await performPasskey(options) };
    }
    return sessionApi.authenticated("/reauthenticate", { method: "POST", data: { currentPassword, factor: proof }, csrfToken });
}
