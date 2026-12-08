export const assurance = {
    password: "urn:identra:acr:password",
    mfa: "urn:identra:acr:mfa",
    passkey: "urn:identra:acr:passkey",
    recovery: "urn:identra:acr:recovery"
};

export function assuranceFor(methods = []) {
    if (methods.includes("recovery_code")) return assurance.recovery;
    if (methods.includes("webauthn")) return assurance.passkey;
    if (methods.includes("mfa")) return assurance.mfa;
    return assurance.password;
}

export function meetsAssurance(methods, requested) {
    const actual = assuranceFor(methods);
    if (!requested.length) return true;
    return requested.includes(actual) ||
        (actual === assurance.passkey && requested.includes(assurance.mfa)) ||
        (methods?.includes("pwd") && actual !== assurance.recovery && requested.includes(assurance.password));
}

export const strongAuthentication = methods => meetsAssurance(methods, [assurance.mfa]);

export const requestedAssurance = value => typeof value === "string" ? value.split(" ").filter(Boolean) : [];

export function oidcAssuranceSatisfied(auth, request) {
    if (!auth) return false;
    const methods = auth.record.amr;
    return assuranceFor(methods) !== assurance.recovery && (!auth.user.mfaEnabled || strongAuthentication(methods)) &&
        meetsAssurance(methods, requestedAssurance(request.acr_values));
}
