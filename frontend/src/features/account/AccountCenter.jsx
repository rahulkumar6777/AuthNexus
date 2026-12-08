import { useCallback, useEffect, useRef, useState } from "react";
import { Link, NavLink, Route, Routes } from "react-router";
import { ChevronRight, CircleUserRound, Clock3, Fingerprint, LayoutGrid, Monitor, Settings2, ShieldCheck, Trash2 } from "lucide-react";
import { ErrorMessage } from "../../components/FormControls.jsx";
import AccountStep from "../auth/components/AccountStep.jsx";
import { sessionApi } from "../auth/services/sessionApi.js";
import { PersonalInformation, Preferences } from "./ProfileSettings.jsx";
import { AccountManagement, Privacy, SignInSecurity } from "./SecuritySettings.jsx";
import { formatDate } from "./account-format.js";
import { Avatar, SectionTitle } from "./AccountUi.jsx";

const navigation = [
    ["", "Overview", LayoutGrid], ["personal", "Personal information", CircleUserRound],
    ["security", "Sign-in and security", ShieldCheck], ["devices", "Devices and sessions", Monitor],
    ["activity", "Security activity", Clock3], ["privacy", "Privacy and data", Fingerprint],
    ["preferences", "Preferences", Settings2], ["management", "Account management", Trash2]
];
const activityNames = {
    login_succeeded: "Signed in", login_failed: "Unsuccessful sign-in", login_lockout: "Sign-in temporarily limited",
    session_created: "Session started", session_revoked: "Session ended", logout: "Signed out",
    logout_all: "Signed out all devices", logout_others: "Signed out other devices", session_rotated: "Session renewed",
    reauthenticated: "Password confirmed", password_changed: "Password changed", password_reset: "Password reset",
    email_changed: "Email changed", notice_suspicious_login: "Suspicious sign-in notice"
};
function Activity({ compact = false }) {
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

function Overview({ profile, sessions }) {
    const current = sessions?.find(session => session.current);
    return <>
        <SectionTitle title="Account overview" description="Your profile and the devices signed in to Identra." />
        <div className="settings-identity"><Avatar user={profile} source={profile.avatar} />
            <div><h2>{profile.name}</h2><p>{profile.username ? `@${profile.username} · ` : ""}{profile.email}</p>
                <p>Verified email · Account created {formatDate(profile.createdAt)}</p></div>
        </div>
        <dl className="settings-summary">
            <div><dt>Active sessions</dt><dd>{sessions?.length ?? "Loading…"}</dd></div>
            <div><dt>This session</dt><dd>{current ? `${current.browser} on ${current.operatingSystem}` : "Unavailable"}</dd></div>
            <div><dt>Password last changed</dt><dd>{formatDate(profile.passwordChangedAt)}</dd></div>
        </dl>
        <div className="settings-shortcuts">
            <Link to="/account/personal">Edit personal information <ChevronRight size={15} /></Link>
            <Link to="/account/security">Manage sign-in and security <ChevronRight size={15} /></Link>
        </div>
        <section className="settings-section">
            <div className="settings-section-heading"><h2>Recent security activity</h2><Link className="text-link" to="/account/activity">View activity</Link></div>
            <Activity compact />
        </section>
    </>;
}

export default function AccountCenter({ auth, sessions, busy, error, onChange, perform, showLegal }) {
    const [profile, setProfile] = useState(null);
    const [problem, setProblem] = useState("");
    const [loadKey, setLoadKey] = useState(0);
    const [mobileOpen, setMobileOpen] = useState(false);

    useEffect(() => {
        const controller = new AbortController();
        sessionApi.account("/profile", { signal: controller.signal }).then(
            data => { if (!controller.signal.aborted) { setProfile(data); setProblem(""); } },
            failure => { if (!controller.signal.aborted) setProblem(failure.message); }
        );
        return () => controller.abort();
    }, [loadKey]);

    if (!profile) return <>
        <SectionTitle title="Your account" />
        {problem ? <><ErrorMessage message={problem} /><button type="button" className="secondary-button" onClick={() => setLoadKey(key => key + 1)}>Retry</button></>
            : <p role="status" className="settings-muted">Loading your account…</p>}
    </>;

    const saved = data => setProfile(previous => ({ ...previous, ...data }));

    return <div className="settings-layout">
        <aside className="settings-sidebar">
            <div className="settings-sidebar-user"><Avatar user={profile} source={profile.avatar} />
                <div><strong>{profile.name}</strong><small>{profile.email}</small></div>
            </div>
            <Link className="text-link mb-4" to="/console">Developer Console <ChevronRight size={14} aria-hidden="true" /></Link>
            <button type="button" className="secondary-button settings-nav-toggle" aria-expanded={mobileOpen} aria-controls="account-navigation"
                onClick={() => setMobileOpen(open => !open)}>Account sections <ChevronRight size={16} /></button>
            <nav id="account-navigation" aria-label="Account settings" data-open={mobileOpen}>
                {navigation.map(([path, label, Icon]) =>
                    <NavLink key={path} to={path ? `/account/${path}` : "/account"} end
                        onClick={() => setMobileOpen(false)}><Icon size={17} aria-hidden="true" />{label}</NavLink>
                )}
            </nav>
        </aside>
        <div className="settings-content">
            <Routes>
                <Route path="/account" element={<Overview profile={profile} sessions={sessions} />} />
                <Route path="/account/personal" element={<PersonalInformation profile={profile} perform={perform} onSaved={saved} />} />
                <Route path="/account/security" element={<SignInSecurity profile={profile} sessions={sessions} perform={perform} />} />
                <Route path="/account/devices" element={<AccountStep auth={auth} sessions={sessions} busy={busy} error={error} onChange={onChange} />} />
                <Route path="/account/activity" element={<Activity />} />
                <Route path="/account/privacy" element={<Privacy profile={profile} showLegal={showLegal} perform={perform} />} />
                <Route path="/account/preferences" element={<Preferences profile={profile} perform={perform} onSaved={preferences => saved({ preferences })} />} />
                <Route path="/account/management" element={<AccountManagement profile={profile} perform={perform} />} />
                <Route path="*" element={<><SectionTitle title="Account section unavailable" /><Link className="text-link" to="/account">Back to overview</Link></>} />
            </Routes>
        </div>
    </div>;
}
