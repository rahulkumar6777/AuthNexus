import { useEffect, useRef, useState } from "react";
import { ChevronRight, Link2 } from "lucide-react";
import { Link, Route, Routes, useNavigate, useParams } from "react-router";
import { ErrorMessage } from "../../components/FormControls.jsx";
import { sessionApi } from "../auth/services/sessionApi.js";
import { ConfirmAction } from "../developer/ConsoleUi.jsx";
import { permissionCopy } from "../oidc/oidc-permissions.js";
import { formatDate } from "./account-format.js";
import { SectionTitle, SettingsBack } from "./AccountUi.jsx";

const base = "/connected-applications";
const route = "/account/connections";

function Logo({ app }) {
    const [failed, setFailed] = useState(false);
    return app.logo && !failed ? <img className="connection-logo" src={`/api/v1/account${base}/${app.id}/logo`}
        alt="" width="40" height="40" onError={() => setFailed(true)} /> :
        <span className="security-row-icon"><Link2 size={18} aria-hidden="true" /></span>;
}

function RemoveAccess({ app, close, perform, done }) {
    return <ConfirmAction onClose={close} perform={(path, options, password, factor) => perform(path, { ...options, password, factor })}
        action={{
            title: app ? `Remove access for ${app.name}?` : "Remove all third-party access?",
            description: "This ends access through Identra. An application may keep information it already copied.",
            path: app ? `${base}/${app.id}` : `${base}/revoke-all`, method: app ? "DELETE" : "POST",
            label: app ? "Remove access" : "Remove all access", danger: true, onDone: done
        }} />;
}

function ConnectionsList({ perform }) {
    const [state, setState] = useState({ applications: [], loading: true });
    const [version, setVersion] = useState(0);
    const [confirming, setConfirming] = useState(false);
    const [notice, setNotice] = useState("");
    const [paging, setPaging] = useState(false);
    const pageRequest = useRef(null);
    const reload = () => {
        pageRequest.current?.abort();
        setPaging(false);
        setState({ applications: [], loading: true });
        setVersion(value => value + 1);
    };

    useEffect(() => {
        const controller = new AbortController();
        void sessionApi.account(base, { signal: controller.signal }).then(
            data => { if (!controller.signal.aborted) setState(data); },
            error => { if (!controller.signal.aborted) setState({ applications: [], error: error.message }); }
        );
        return () => { controller.abort(); pageRequest.current?.abort(); };
    }, [version]);

    async function loadMore() {
        if (paging) return;
        const controller = new AbortController();
        pageRequest.current = controller;
        setPaging(true);
        try {
            const next = await sessionApi.account(`${base}?after=${encodeURIComponent(state.nextCursor)}`, { signal: controller.signal });
            if (!controller.signal.aborted) setState(current => ({ applications: [...current.applications, ...next.applications], nextCursor: next.nextCursor }));
        } catch (error) {
            if (!controller.signal.aborted) setState(current => ({ ...current, error: error.message }));
        } finally {
            if (!controller.signal.aborted) setPaging(false);
        }
    }

    return <>
        <SectionTitle title="Connected applications" description="Review the applications you’ve allowed to use your Identra account." />
        {state.loading && <p role="status" className="settings-muted">Loading connected applications…</p>}
        {notice && <p role="status" className="notice">{notice}</p>}
        <ErrorMessage message={state.error} />
        {state.error && <button type="button" className="secondary-button" onClick={reload}>Retry</button>}
        {!state.loading && !state.error && state.applications.length === 0 && <div className="security-setup">
            <h2>No connected applications</h2><p>Applications appear here when you sign in with Identra and allow access.</p>
        </div>}
        {state.applications.length > 0 && <div className="security-rows">{state.applications.map(app => <Link key={app.id}
            className="security-row" to={`${route}/${app.id}`} aria-label={`View access for ${app.name}`}>
            <span className="connection-row-logo"><Logo app={app} /></span>
            <span className="security-row-copy"><strong>{app.name}</strong><small>{app.publisher || "Publisher unavailable"}</small></span>
            <span className="security-row-status">{app.active ? "Active access" : "Access unavailable"}</span>
            <ChevronRight size={17} className="security-row-arrow" aria-hidden="true" />
        </Link>)}</div>}
        {state.nextCursor && <div className="settings-actions"><button type="button" className="text-link" disabled={paging}
            onClick={loadMore}>{paging ? "Loading…" : "Load more"}</button></div>}
        {state.applications.length > 0 && <section className="settings-section">
            <h2>Manage third-party access</h2>
            <p>Removing access prevents future use through Identra. It leaves any copies already held by the application.</p>
            <div className="settings-actions"><button type="button" className="secondary-button" disabled={paging}
                onClick={() => setConfirming(true)}>Remove all third-party access</button></div>
        </section>}
        {confirming && <RemoveAccess close={() => setConfirming(false)} perform={perform} done={() => {
            setNotice("Third-party access removed."); reload();
        }} />}
    </>;
}

function ConnectionDetails({ perform }) {
    const { id } = useParams();
    const navigate = useNavigate();
    const [state, setState] = useState({ loading: true });
    const [version, setVersion] = useState(0);
    const [confirming, setConfirming] = useState(false);
    useEffect(() => {
        const controller = new AbortController();
        void sessionApi.account(`${base}/${encodeURIComponent(id)}`, { signal: controller.signal }).then(
            data => { if (!controller.signal.aborted) setState({ data, id }); },
            error => { if (!controller.signal.aborted) setState({ error: error.message, id }); }
        );
        return () => controller.abort();
    }, [id, version]);

    const app = state.id === id ? state.data : null;
    const error = state.id === id ? state.error : null;
    return <>
        <SettingsBack to={route}>Connected applications</SettingsBack>
        <SectionTitle title={app?.name ?? "Application access"} description={app?.description} />
        {!app && !error && <p role="status" className="settings-muted">Loading application access…</p>}
        <ErrorMessage message={error} />
        {error && <button type="button" className="text-link" onClick={() => { setState({ loading: true }); setVersion(value => value + 1); }}>Retry</button>}
        {app && <>
            <div className="settings-identity"><Logo app={app} /><div><strong>{app.publisher || "Publisher unavailable"}</strong>
                <p>{app.environment === "development" ? "Development application" : app.environment === "production" ? "Production application" : "Environment unavailable"}</p></div></div>
            <dl className="settings-rows">
                <div><dt>Authorization granted</dt><dd>{formatDate(app.grantedAt)}</dd></div>
                <div><dt>Access status</dt><dd>{app.active ? "Active" : "Unavailable"}</dd></div>
            </dl>
            <section className="settings-section">
                <div className="settings-section-heading"><h2>Information you allowed</h2></div>
                <ul className="security-permissions">{app.permissions.filter(scope => permissionCopy[scope]).map(scope => <li key={scope}>
                    <strong>{permissionCopy[scope][0]}</strong><small>{permissionCopy[scope][1]}</small>
                </li>)}</ul>
                <div className="settings-actions">
                    {app.privacyPolicy && <a className="text-link" href={app.privacyPolicy} target="_blank" rel="noopener noreferrer">Privacy policy</a>}
                    {app.termsOfService && <a className="text-link" href={app.termsOfService} target="_blank" rel="noopener noreferrer">Terms of service</a>}
                </div>
            </section>
            <section className="settings-section">
                <h2>Remove access</h2><p>The application may keep information it already copied.</p>
                <div className="settings-actions"><button type="button" className="secondary-button danger-button" onClick={() => setConfirming(true)}>Remove access</button></div>
            </section>
            {confirming && <RemoveAccess app={app} close={() => setConfirming(false)} perform={perform} done={() => navigate(route, { replace: true })} />}
        </>}
    </>;
}

export default function ConnectedApplications({ perform }) {
    return <Routes>
        <Route index element={<ConnectionsList perform={perform} />} />
        <Route path=":id" element={<ConnectionDetails perform={perform} />} />
    </Routes>;
}
