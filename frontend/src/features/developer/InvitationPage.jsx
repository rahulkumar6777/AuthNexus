import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router";
import AuthLayout from "../../components/AuthLayout.jsx";
import { usePageTitle } from "../../components/usePageTitle.js";
import { ErrorMessage, PrimaryButton } from "../../components/FormControls.jsx";
import { useAccountAction } from "../account/useAccountAction.js";
import { formatDate } from "../account/account-format.js";
import { sessionApi } from "../auth/services/sessionApi.js";
import { signupApi } from "../auth/services/signupApi.js";
import { DeveloperTerms } from "./ConsoleUi.jsx";
import { forgetInvitation, getInvitation } from "./invitation-state.js";

export default function InvitationPage() {
    usePageTitle("Workspace invitation");
    const navigate = useNavigate();
    const action = useAccountAction();
    const [state, setState] = useState({ loading: true });
    const [attempt, setAttempt] = useState(0);
    const [legal, setLegal] = useState({ data: null, error: "" });
    const [accepted, setAccepted] = useState(false);
    const token = getInvitation();

    function loadLegal() {
        void signupApi.legal().then(data => setLegal({ data, error: "" }),
            failure => setLegal({ data: null, error: failure.message }));
    }

    useEffect(() => {
        loadLegal();
    }, []);

    useEffect(() => {
        if (!token) return;
        const controller = new AbortController();
        const signal = controller.signal;
        const load = async () => {
            const auth = await sessionApi.me(signal);
            const preview = await sessionApi.authenticated("/preview", {
                method: "POST", scope: "invitations", csrfToken: auth.csrfToken, data: { token }, signal
            });
            const identity = await sessionApi.authenticated("/me", { scope: "developer", signal });
            if (!signal.aborted) setState({ auth, preview, terms: identity.accepted ? null : identity.terms });
        };
        load().catch(error => { if (!signal.aborted) setState({ error }); });
        return () => controller.abort();
    }, [token, attempt]);

    async function accept(event) {
        event.preventDefault();
        if (state.terms && !accepted) return;
        await action.run(async () => {
            const work = async () => {
                const csrfToken = state.auth.csrfToken;
                if (state.terms) await sessionApi.authenticated("/terms", {
                    scope: "developer", method: "POST", csrfToken, data: { termsVersion: state.terms.version }
                });
                return sessionApi.authenticated("/accept", { scope: "invitations", method: "POST", csrfToken, data: { token } });
            };
            const result = await (navigator.locks ? navigator.locks.request("identra-session", work) : work());
            forgetInvitation();
            navigate(`/console/${result.organizationId}`, { replace: true });
        });
    }

    return <AuthLayout step={null} legal={legal} reloadLegal={loadLegal} variant="login">{() => <>
        <header className="step-header"><h1>{state.preview ? "Join this workspace?" : "Workspace invitation"}</h1>
            <p>Use the Identra account that owns the verified email address the invitation was sent to.</p></header>
        {!token ? <>
            <p className="notice">Open the original invitation from your email to continue.</p>
            <p className="legal-note"><Link className="inline-link" to="/console">Back to workspaces</Link></p>
        </> : state.preview ? <form className="form-stack" onSubmit={accept}>
            <div className="verified-email"><span>{state.preview.name}<small>Role: {state.preview.role} · Expires {formatDate(state.preview.expiresAt)}</small></span></div>
            <DeveloperTerms terms={state.terms} accepted={accepted} setAccepted={setAccepted} />
            <ErrorMessage message={action.error} />
            <PrimaryButton pending={action.pending} disabled={Boolean(state.terms && !accepted)}>Accept invitation</PrimaryButton>
            <Link to="/account" className="text-link" onClick={forgetInvitation}>Decline and return to account</Link>
        </form> : state.error?.status === 401 ? <div className="form-stack">
            <Link className="secondary-button" to="/login">Sign in</Link>
            <Link className="text-link" to="/signup">Create an Identra account</Link>
        </div> : state.error ? <>
            <ErrorMessage message={state.error.status === 404 ? "This invitation is unavailable for the current account." : state.error.message} />
            {state.error.status === 404 && <p className="legal-note"><Link className="inline-link" to="/account/devices">Review the current account or sign out</Link></p>}
            <button type="button" className="text-link" onClick={() => { setState({ loading: true }); setAttempt(value => value + 1); }}>Retry invitation</button>
        </> : <p role="status">Checking the invitation…</p>}
    </>}</AuthLayout>;
}
