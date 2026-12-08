import { useEffect, useState } from "react";
import { supportsPasskeys } from "./passkeys.js";
import { sessionApi } from "./sessionApi.js";

export const usableMethods = methods => methods.filter(method => method !== "passkey" || supportsPasskeys());

export function factorMethod(methods, selected) {
    const available = usableMethods(methods);
    return available.includes(selected) ? selected : available[0];
}

export function factorFrom(form, methods, selected) {
    const method = factorMethod(methods, selected);
    if (!method) return undefined;
    return method === "passkey" ? { method } : { method, code: form.get("factor-code")?.trim() };
}

export function useFactorMethods(enabled) {
    const [methods, setMethods] = useState([]);
    const [error, setError] = useState("");
    const [retry, setRetry] = useState(0);
    useEffect(() => {
        if (!enabled) return;
        const controller = new AbortController();
        void sessionApi.account("/security/mfa", { signal: controller.signal }).then(data => {
            if (!controller.signal.aborted) { setMethods([...new Set(data.factors.map(factor => factor.type))]); setError(""); }
        }, failure => { if (!controller.signal.aborted) setError(failure.message); });
        return () => controller.abort();
    }, [enabled, retry]);
    return { methods: enabled ? methods : [], error, retry: () => setRetry(value => value + 1) };
}
