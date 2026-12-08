import { useEffect, useState } from "react";
import { Link, useParams } from "react-router";
import AuthLayout from "../../components/AuthLayout.jsx";
import { ErrorMessage } from "../../components/FormControls.jsx";
import { usePageTitle } from "../../components/usePageTitle.js";
import { signupApi } from "../auth/services/signupApi.js";
import { validInteractionId } from "./oidc-continuation.js";
import { permissionCopy } from "./oidc-permissions.js";
import "./oidc.css";

export default function OidcInteraction() {
    const { uid } = useParams();
    const path = `/oidc/interaction/${uid}`;
    const [state, setState] = useState({ loading: true });
    const [retry, setRetry] = useState(0);
    const [pending, setPending] = useState(false);
    const [problem, setProblem] = useState("");
    const [legal, setLegal] = useState({ data: null, error: "" });
    usePageTitle(state.expired ? "Authorization expired" : state.error || !validInteractionId(uid) ? "Authorization unavailable" :
        state.data?.prompt === "consent" ? "Review application permissions" : "Choose an account");

    function loadLegal() {
        void signupApi.legal().then(data => setLegal({ data, error: "" }),
            error => setLegal({ data: null, error: error.message }));
    }

    useEffect(() => { loadLegal(); }, []);
    useEffect(() => {
        if (!validInteractionId(uid)) return;
        const controller = new AbortController();
        fetch(`${path}/details`, { credentials: "same-origin", cache: "no-store", signal: controller.signal }).then(async response => {
            const data = await response.json();
            if (!controller.signal.aborted) setState(response.ok ? { data } : { error: data.message, expired: response.status === 410 });
        }).catch(() => {
            if (!controller.signal.aborted) setState({ error: "Authorization details are temporarily unavailable." });
        });
        return () => controller.abort();
    }, [uid, path, retry]);

    async function submit(action) {
        if (pending) return;
        setPending(true);
        setProblem("");
        try {
            const response = await fetch(`${path}/submit`, {
                method: "POST", credentials: "same-origin", cache: "no-store",
                headers: { "Content-Type": "application/json", "X-CSRF-Token": state.data.csrfToken },
                body: JSON.stringify({ action })
            });
            const body = await response.json();
            if (response.status === 410) {
                setState({ error: body.message, expired: true });
            } else if (!response.ok || (body.resume !== `/oauth/authorize/${uid}` &&
                !(action === "switch" && typeof body.resume === "string" && body.resume.startsWith("/oauth/authorize?")))) {
                setProblem(body.message ?? "Authorization could not continue.");
            } else window.location.assign(body.resume);
        } catch {
            setProblem("Check your connection and try again.");
        } finally {
            setPending(false);
        }
    }

    const data = state.data;
    return <AuthLayout step={null} legal={legal} reloadLegal={loadLegal} variant="login"
        brandDescription="Review what the application can access before you continue.">{() => (
        <div className="oidc-interaction">
            {!validInteractionId(uid) || state.error ? <>
                <header className="step-header"><h1>{state.expired ? "Authorization expired" : "Authorization unavailable"}</h1></header>
                <ErrorMessage message={state.error ?? "Return to the application and start sign-in again."} />
                {!state.expired && validInteractionId(uid) && <button type="button" className="secondary-button"
                    onClick={() => { setState({ loading: true }); setRetry(value => value + 1); }}>Try again</button>}
            </> : state.loading ? <p role="status">Checking authorization…</p> : <>
                <header className="step-header">
                    {data.application.logo && <img className="oidc-logo" src={`${path}/logo`} alt="" width="44" height="44" />}
                    <h1>{data.prompt === "consent" ? "Allow access to your account?" : "Continue with Identra"}</h1>
                    <p><strong>{data.application.name}</strong> by {data.application.organization}</p>
                    <p>{data.application.environment === "production" ? "Production application" : "Development application"}</p>
                </header>
                {data.account && <div className="oidc-account" aria-label="Selected Identra account">
                    <span>Selected Identra account</span><strong>{data.account.name}</strong><span>{data.account.email}</span>
                    <button type="button" className="text-link" disabled={pending} onClick={() => submit("switch")}>Use another account</button>
                </div>}
                {data.prompt === "consent" && <ul className="oidc-scopes" aria-label="Information requested by the application">
                    {data.scopes.filter(scope => permissionCopy[scope]).map(scope => <li key={scope}>
                        <strong>{permissionCopy[scope][0]}</strong><span>{permissionCopy[scope][1]}</span>
                    </li>)}
                </ul>}
                {data.strongerAuthentication && <p className="notice" role="status">
                    This request needs stronger authentication. Sign in with an authenticator or passkey accepted by the application.
                </p>}
                <ErrorMessage message={problem} />
                {!data.account || data.fresh ? <div className="oidc-actions">
                    <Link className="secondary-button" to={`/login?oidc=${uid}${data.fresh ? "&fresh=1" : ""}`}
                        state={data.emailHint ? { emailHint: data.emailHint } : undefined}>Sign in</Link>
                    {!data.account && <Link className="text-link" to={`/signup?oidc=${uid}`}>Create an Identra account</Link>}
                </div> : data.prompt === "login" ? <button className="secondary-button" disabled={pending} type="button"
                    onClick={() => submit("login")}>Continue as {data.account.name}</button> :
                    <div className="oidc-actions">
                        <button className="secondary-button" disabled={pending} type="button" onClick={() => submit("deny")}>Deny</button>
                        <button className="primary-button" disabled={pending} type="button" onClick={() => submit("allow")}>Allow</button>
                    </div>}
                {(data.application.privacyPolicy || data.application.termsOfService) && <div className="oidc-links">
                    {data.application.privacyPolicy && <a href={data.application.privacyPolicy} target="_blank" rel="noopener noreferrer">Application privacy policy</a>}
                    {data.application.termsOfService && <a href={data.application.termsOfService} target="_blank" rel="noopener noreferrer">Application terms</a>}
                </div>}
                {data.prompt === "consent" && <p className="settings-muted">You can remove this application’s access from Connected applications in Identra.</p>}
            </>}
        </div>
    )}</AuthLayout>;
}
