import { useEffect, useRef, useState } from "react";

export function useAccountAction() {
    const current = useRef(false);
    const [pending, setPending] = useState(false);
    const [error, setError] = useState("");
    const [message, setMessage] = useState("");

    async function run(work) {
        if (current.current) return false;
        current.current = true;
        setPending(true);
        setError("");
        setMessage("");
        try {
            await work();
            return true;
        } catch (failure) {
            setError(failure.message);
            return false;
        } finally {
            current.current = false;
            setPending(false);
        }
    }

    return { run, pending, error, message, setMessage };
}

export function useUnsavedChanges(dirty) {
    useEffect(() => {
        if (!dirty) return;
        const unload = event => { event.preventDefault(); event.returnValue = ""; };
        const navigate = event => {
            const anchor = event.target instanceof Element && event.target.closest("a[href]");
            if (anchor && anchor.origin === window.location.origin && anchor.pathname !== window.location.pathname &&
                !window.confirm("Leave without saving your changes?")) {
                event.preventDefault();
                event.stopPropagation();
            }
        };
        window.addEventListener("beforeunload", unload);
        document.addEventListener("click", navigate, true);
        return () => {
            window.removeEventListener("beforeunload", unload);
            document.removeEventListener("click", navigate, true);
        };
    }, [dirty]);
}
