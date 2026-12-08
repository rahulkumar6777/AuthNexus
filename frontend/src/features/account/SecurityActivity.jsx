import { useCallback, useEffect, useRef, useState } from "react";
import { ErrorMessage } from "../../components/FormControls.jsx";
import { sessionApi } from "../auth/services/sessionApi.js";
import { formatDate } from "./account-format.js";
import { SectionTitle } from "./AccountUi.jsx";

const activityNames = {
    login_succeeded: "Signed in", login_failed: "Unsuccessful sign-in", login_lockout: "Sign-in temporarily limited",
    session_created: "Session started", session_revoked: "Session ended", logout: "Signed out",
    logout_all: "Signed out all devices", logout_others: "Signed out other devices", session_rotated: "Session renewed",
    reauthenticated: "Identity verified", password_changed: "Password changed", password_reset: "Password reset",
    email_changed: "Email changed", notice_suspicious_login: "Suspicious sign-in notice",
    oauth_sign_in: "Application sign-in", oauth_consent_granted: "Application permissions approved",
    oauth_consent_updated: "Additional permissions approved", oauth_verification_failed: "Application request verification failed",
    oauth_consent_denied: "Application permissions denied", oauth_access_revoked: "Application access removed",
    oauth_access_revoked_all: "All third-party access removed", mfa_factor_added: "Authentication method added or replaced",
    mfa_factor_removed: "Authentication method removed", mfa_backup_used: "Recovery code used", mfa_backup_regenerated: "Recovery codes generated",
    mfa_passkey_renamed: "Passkey renamed"
};
export default function Activity({ compact = false }) {
    const [state, setState] = useState({ events: [], nextCursor: null, loading: true, error: "" });
    const request = useRef(null);
    const load = useCallback(async (cursor) => {
        request.current?.abort();
        const controller = new AbortController();
        request.current = controller;
        setState(value => ({ ...value, loading: true, error: "" }));
        try {
            const data = await sessionApi.account(`/security/activity${cursor ? `?after=${encodeURIComponent(cursor)}` : ""}`, { signal: controller.signal });
            if (!controller.signal.aborted) setState(value => ({
                events: cursor ? [...value.events, ...data.events] : data.events,
                nextCursor: data.nextCursor, loading: false, error: ""
            }));
        } catch (error) {
            if (!controller.signal.aborted) setState(value => ({ ...value, loading: false, error: error.message }));
        }
    }, []);

    useEffect(() => {
        const timer = window.setTimeout(() => load(), 0);
        return () => { window.clearTimeout(timer); request.current?.abort(); };
    }, [load]);

    return <>
        {!compact && <SectionTitle title="Security activity" description="Review recent sign-ins and changes to your account." />}
        {state.loading && <p role="status" className="settings-muted">Loading activity…</p>}
        <ErrorMessage message={state.error} />
        {state.error && <button type="button" className="text-link" onClick={() => load()}>Retry</button>}
        {!state.loading && !state.error && !state.events.length && <p className="settings-muted">No recent activity.</p>}
        <ul className="settings-activity">
            {(compact ? state.events.slice(0, 3) : state.events).map(event =>
                <li key={event.id}>
                    <span><strong>{activityNames[event.type] ?? "Account activity"}</strong>{event.device && <small>{event.device.replaceAll("|", " · ")}</small>}</span>
                    <time dateTime={event.at}>{formatDate(event.at)}</time>
                </li>
            )}
        </ul>
        {!compact && state.nextCursor && <button type="button" className="secondary-button"
            disabled={state.loading} onClick={() => load(state.nextCursor)}>Load earlier activity</button>}
    </>;
}
