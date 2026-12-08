import { useCallback, useEffect, useState } from "react";
import { sessionApi } from "../auth/services/sessionApi.js";

export function useConsoleData(scope, path, partition = "") {
    const [result, setResult] = useState({ data: null, error: null, key: "" });
    const [version, setVersion] = useState(0);
    const key = `${partition}:${scope}:${path}`;
    const reload = useCallback(() => setVersion(value => value + 1), []);
    useEffect(() => {
        if (!path) return;
        const controller = new AbortController();
        sessionApi.authenticated(path, { scope, signal: controller.signal }).then(
            data => { if (!controller.signal.aborted) setResult({ key, data, error: null }); },
            error => { if (!controller.signal.aborted) setResult({ key, data: null, error }); }
        );
        return () => controller.abort();
    }, [scope, path, key, version]);

    const current = result.key === key ? result : { data: null, error: null };
    return { ...current, reload };
}

export function useConsolePage(scope, path, filter = "") {
    const [extra, setExtra] = useState(null);
    const [busy, setBusy] = useState(false);
    const key = `${path}${filter ? `?${filter}` : ""}`;
    const resource = useConsoleData(scope, key);
    const last = extra?.key === key ? extra : null;
    return {
        ...resource,
        items: [...(resource.data?.items ?? []), ...(last?.items ?? [])],
        more: last ? last.nextCursor : resource.data?.nextCursor,
        busy,
        next: async () => {
            const cursor = last ? last.nextCursor : resource.data?.nextCursor;
            if (!cursor || busy) return;
            setBusy(true);
            try {
                const result = await sessionApi.authenticated(
                    `${key}${filter ? "&" : "?"}after=${encodeURIComponent(cursor)}`, { scope });
                setExtra({ key, items: [...(last?.items ?? []), ...result.items], nextCursor: result.nextCursor });
            } finally {
                setBusy(false);
            }
        },
        reload: () => { setExtra(null); resource.reload(); }
    };
}
