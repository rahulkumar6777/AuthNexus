import { useEffect, useRef, useState } from "react";
import { Monitor, Smartphone, Tablet } from "lucide-react";
import { ErrorMessage } from "../../../components/FormControls.jsx";
import { usePageTitle } from "../../../components/usePageTitle.js";

const when = value => new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));

export default function AccountStep({ auth, sessions, busy, error, onChange }) {
    usePageTitle("Devices and sessions");
    const [action, setAction] = useState(null);
    const dialog = useRef(null);
    const { user } = auth;

    useEffect(() => {
        if (action && !dialog.current.open) dialog.current.showModal();
    }, [action]);

    async function confirm() {
        if (await onChange(action.path, action.method)) {
            dialog.current?.close();
            setAction(null);
        }
    }

    return (
        <>
            <header className="step-header account-heading">
                <div><h1>Devices and sessions</h1><p>{user.name} · {user.email}</p></div>
                <button type="button" className="secondary-button" disabled={busy} onClick={() =>
                    setAction({ path: "/logout", title: "Sign out of this device?", confirm: "Sign out", body: "You can sign in again with your email and password." })
                }>Sign out</button>
            </header>
            <section className="session-panel" aria-labelledby="sessions-title">
                <div className="session-section-heading">
                    <div><h2 id="sessions-title">Active sessions</h2><p>Review where you’re signed in and end sessions you no longer use.</p></div>
                </div>
                {sessions === null ? <p role="status">Loading active sessions…</p>
                    : sessions.length === 0 ? <p>No active sessions to display.</p>
                        : <ul className="session-list">
                            {sessions.map(session => {
                                const Icon = session.deviceCategory === "Mobile" ? Smartphone : session.deviceCategory === "Tablet" ? Tablet : Monitor;

                                return (
                                    <li key={session.sessionId}>
                                        <div className="session-icon"><Icon size={20} aria-hidden="true" /></div>
                                        <div className="session-info">
                                            <strong>{session.browser} on {session.operatingSystem}</strong>
                                            {session.current && <span className="current-session">This device</span>}
                                            <p>{session.deviceCategory} · Started {when(session.createdAt)}</p>
                                            <p>Last active {when(session.lastActiveAt)}</p>
                                            <p>{session.rememberMe ? "Remembered session" : "Browser session"} · Ends {when(session.expiresAt)}</p>
                                        </div>
                                        {!session.current && <button type="button" className="secondary-button" disabled={busy}
                                            aria-label={`End session on ${session.browser} on ${session.operatingSystem}, started ${when(session.createdAt)}`}
                                            onClick={() => setAction({
                                                path: `/sessions/${session.sessionId}`, method: "DELETE", title: "End this session?",
                                                confirm: "End session", body: "That device will need to sign in again."
                                            })}>End session</button>}
                                    </li>
                                );
                            })}
                        </ul>}
                <div className="session-buttons">
                    <button type="button" className="secondary-button" disabled={busy || !sessions?.some(item => !item.current)} onClick={() =>
                        setAction({ path: "/logout-others", title: "Sign out other devices?", confirm: "Sign out other devices", body: "This device will stay signed in." })
                    }>Sign out other devices</button>
                    <button type="button" className="secondary-button danger-button" disabled={busy} onClick={() =>
                        setAction({ path: "/logout-all", title: "Sign out all devices?", confirm: "Sign out all devices", body: "Every device, including this one, will need to sign in again." })
                    }>Sign out all devices</button>
                </div>
            </section>
            {!action && <ErrorMessage message={error} />}
            <dialog className="legal-dialog" ref={dialog} aria-labelledby="session-action-title"
                onCancel={event => { if (busy) event.preventDefault(); }}
                onClose={() => setAction(null)}>
                {action && <>
                    <h2 id="session-action-title">{action.title}</h2><p>{action.body}</p>
                    <ErrorMessage message={error} />
                    <div className="flex flex-wrap justify-end gap-3">
                        <button type="button" className="secondary-button" disabled={busy} onClick={() => dialog.current.close()}>Cancel</button>
                        <button type="button" className="secondary-button danger-button" disabled={busy} onClick={confirm}>
                            {busy ? "Working…" : action.confirm}
                        </button>
                    </div>
                </>}
            </dialog>
        </>
    );
}
