import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router";
import AuthLayout from "../../../components/AuthLayout.jsx";
import { ErrorMessage } from "../../../components/FormControls.jsx";
import { signupApi } from "../services/signupApi.js";
import { sessionApi } from "../services/sessionApi.js";
import AccountCenter from "../../account/AccountCenter.jsx";
import LoginStep from "./LoginStep.jsx";
import { getInvitation } from "../../developer/invitation-state.js";
import { oidcContinuation } from "../../oidc/oidc-continuation.js";

const cookieOperation = task => navigator.locks ? navigator.locks.request("identra-session", task) : task();

export default function AccountPortal() {
    const { pathname, search, state } = useLocation();
    const oidc = oidcContinuation(search);
    const freshOidc = oidc?.fresh === true;
    const signInDestination = oidc ? `/oidc/interaction/${oidc.uid}` :
        getInvitation() ? "/invitation" : state?.fromConsole ? "/console" : "/account";
    const inAccount = pathname === "/account" || pathname.startsWith("/account/");
    const navigate = useNavigate();
    const [auth, setAuth] = useState(null);
    const [sessions, setSessions] = useState(null);
    const [checking, setChecking] = useState(true);
    const [checkError, setCheckError] = useState("");
    const [error, setError] = useState("");
    const [busy, setBusy] = useState(false);
    const [expired, setExpired] = useState(false);
    const [legal, setLegal] = useState({ data: null, error: "" });
    const refreshRequest = useRef(null);
    const pendingChange = useRef(false);
    const channel = useRef(null);

    const reloadLegal = useCallback(() => {
        signupApi.legal().then(data => setLegal({ data, error: "" }), failure => setLegal({ data: null, error: failure.message }));
    }, []);

    const refresh = useCallback(async ({ hide = false } = {}) => {
        if (pendingChange.current) return;
        refreshRequest.current?.abort();
        const controller = new AbortController();
        refreshRequest.current = controller;
        if (hide) setChecking(true);

        try {
            const current = await sessionApi.me(controller.signal);
            const active = await sessionApi.list(controller.signal);
            if (controller.signal.aborted) return;
            setAuth(current);
            setSessions(active);
            setCheckError("");
            if (!inAccount && !freshOidc) navigate(signInDestination, { replace: true });
        } catch (failure) {
            if (controller.signal.aborted) return;
            setAuth(null);
            setSessions(null);
            if (failure.status === 401) {
                setCheckError("");
                if (inAccount) {
                    setExpired(true);
                    navigate("/login", { replace: true });
                }
            } else {
                setCheckError(failure.message);
            }
        } finally {
            if (!controller.signal.aborted) setChecking(false);
        }
    }, [navigate, inAccount, signInDestination, freshOidc]);

    useEffect(() => {
        reloadLegal();
    }, [reloadLegal]);

    useEffect(() => {
        const recheck = () => { void refresh({ hide: true }); };
        const onPageShow = event => { if (event.persisted) recheck(); };
        const onFocus = () => { if (!document.hidden) void refresh(); };
        const poll = window.setInterval(onFocus, 30000);
        channel.current = typeof BroadcastChannel === "function" ? new BroadcastChannel("identra-auth") : null;
        if (channel.current) channel.current.onmessage = recheck;
        window.addEventListener("focus", onFocus);
        window.addEventListener("pageshow", onPageShow);
        const initial = window.setTimeout(recheck, 0);

        return () => {
            refreshRequest.current?.abort();
            channel.current?.close();
            channel.current = null;
            window.removeEventListener("focus", onFocus);
            window.removeEventListener("pageshow", onPageShow);
            window.clearInterval(poll);
            window.clearTimeout(initial);
        };
    }, [refresh]);

    useEffect(() => {
        if (!auth || !inAccount) return;

        const remaining = Date.parse(auth.session.expiresAt) - Date.now();
        const timer = window.setTimeout(() => { void refresh({ hide: true }); },
            Math.max(0, Math.min(remaining, 2147483647)));
        return () => window.clearTimeout(timer);
    }, [auth, inAccount, refresh]);

    async function run(action) {
        if (pendingChange.current) return false;
        pendingChange.current = true;
        refreshRequest.current?.abort();
        setBusy(true);
        setError("");

        try {
            await cookieOperation(action);
            channel.current?.postMessage("changed");
            return true;
        } catch (failure) {
            if (failure.status === 401 || failure.status === 403) {
                if (inAccount) {
                    pendingChange.current = false;
                    await refresh({ hide: true });
                }
            }
            setError(failure.message);
            return false;
        } finally {
            pendingChange.current = false;
            setBusy(false);
        }
    }

    const login = data => run(async () => {
        const current = await sessionApi.login(data);
        setAuth(current);
        setChecking(true);
        setExpired(false);
        navigate(signInDestination, { replace: true });
    });

    const change = (path, method) => run(async () => {
        const current = await sessionApi.me();
        if (current.session.sessionId !== auth.session.sessionId || current.csrfToken !== auth.csrfToken) {
            throw Object.assign(new Error("Your session changed. Review your sessions and try again."), { status: 403 });
        }
        const result = await sessionApi.change(path, current.csrfToken, method);
        if (result.signedOut) {
            setAuth(null);
            setSessions(null);
            setExpired(false);
            navigate("/login", { replace: true });
        } else {
            setAuth(await sessionApi.me());
            setSessions(await sessionApi.list());
        }
    });

    const perform = (path, { scope = "account", password, endsSession, ...options }) => cookieOperation(async () => {
        if (pendingChange.current) throw new Error("An account change is already in progress.");
        pendingChange.current = true;
        refreshRequest.current?.abort();
        try {
            let csrfToken = auth.csrfToken;
            if (password !== undefined) {
                const refreshed = await sessionApi.authenticated("/reauthenticate", {
                    method: "POST", data: { currentPassword: password }, csrfToken
                });
                csrfToken = refreshed.csrfToken;
                setAuth(value => value?.session.sessionId === auth.session.sessionId ? { ...value, csrfToken } : value);
                channel.current?.postMessage("changed");
            }
            const result = await sessionApi.authenticated(path, { ...options, scope, csrfToken });
            if (endsSession) {
                setAuth(null);
                setSessions(null);
                channel.current?.postMessage("changed");
                navigate("/login", { replace: true });
            } else if (path === "/preferences") {
                setAuth(await sessionApi.me());
            }
            return result;
        } catch (failure) {
            if (failure.message === "Invalid request verification" || failure.message === "Sign in required") {
                pendingChange.current = false;
                void refresh({ hide: true });
            }
            throw failure;
        } finally {
            pendingChange.current = false;
        }
    });

    return (
        <AuthLayout step={null} legal={legal} reloadLegal={reloadLegal} variant={inAccount ? "account" : "login"}
            appearance={inAccount ? auth?.user.preferences.theme : undefined}>
            {showLegal => (
                checking ? <p role="status" className="account-status">Checking your session…</p>
                    : inAccount ? (
                        auth ? <AccountCenter key={auth.user.userId} auth={auth} sessions={sessions} busy={busy}
                            error={error} onChange={change} perform={perform} showLegal={showLegal} />
                            : <div className="form-stack"><ErrorMessage message={checkError || "Your session is unavailable."} />
                                <button type="button" className="secondary-button" onClick={() => refresh({ hide: true })}>Try again</button></div>
                    ) : <LoginStep onSubmit={login} pending={busy} error={error} expired={expired}
                        signupPath={oidc ? `/signup?oidc=${oidc.uid}` : "/signup"} />
            )}
        </AuthLayout>
    );
}
