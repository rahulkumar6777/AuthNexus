import { lazy, Suspense, useEffect, useState } from "react";
import { Link, NavLink, Route, Routes } from "react-router";
import { ChevronRight, CircleUserRound, Clock3, LayoutGrid, Link2, Monitor, Settings2, ShieldCheck, ShieldHalf, Trash2 } from "lucide-react";
import { ErrorMessage } from "../../components/FormControls.jsx";
import AccountStep from "../auth/components/AccountStep.jsx";
import { sessionApi } from "../auth/services/sessionApi.js";
import { PersonalInformation, Preferences } from "./ProfileSettings.jsx";
import { AccountManagement, Privacy } from "./SecuritySettings.jsx";
import { formatDate } from "./account-format.js";
import { Avatar, SectionTitle } from "./AccountUi.jsx";
import Activity from "./SecurityActivity.jsx";

const SecurityCenter = lazy(() => import("./SecurityCenter.jsx"));
const ConnectedApplications = lazy(() => import("./ConnectedApplications.jsx"));

const navigation = [
    ["", "Overview", LayoutGrid], ["personal", "Personal information", CircleUserRound],
    ["security", "Sign-in and security", ShieldCheck], ["devices", "Devices and sessions", Monitor],
    ["activity", "Security activity", Clock3], ["connections", "Connected applications", Link2], ["privacy", "Privacy and data", ShieldHalf],
    ["preferences", "Preferences", Settings2], ["management", "Account management", Trash2]
];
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
                    <NavLink key={path} to={path ? `/account/${path}` : "/account"} end={path !== "security" && path !== "connections"}
                        onClick={() => setMobileOpen(false)}><Icon size={17} aria-hidden="true" />{label}</NavLink>
                )}
            </nav>
        </aside>
        <div className="settings-content">
            <Routes>
                <Route path="/account" element={<Overview profile={profile} sessions={sessions} />} />
                <Route path="/account/personal" element={<PersonalInformation profile={profile} perform={perform} onSaved={saved} />} />
                <Route path="/account/security/*" element={<Suspense fallback={<p role="status">Loading security settings?</p>}>
                    <SecurityCenter profile={profile} sessions={sessions} perform={perform} />
                </Suspense>} />
                <Route path="/account/devices" element={<AccountStep auth={auth} sessions={sessions} busy={busy} error={error} onChange={onChange} />} />
                <Route path="/account/activity" element={<Activity />} />
                <Route path="/account/connections/*" element={<Suspense fallback={<p role="status">Loading connected applications…</p>}>
                    <ConnectedApplications perform={perform} />
                </Suspense>} />
                <Route path="/account/privacy" element={<Privacy profile={profile} showLegal={showLegal} perform={perform} />} />
                <Route path="/account/preferences" element={<Preferences profile={profile} perform={perform} onSaved={preferences => saved({ preferences })} />} />
                <Route path="/account/management" element={<AccountManagement profile={profile} perform={perform} />} />
                <Route path="*" element={<><SectionTitle title="Account section unavailable" /><Link className="text-link" to="/account">Back to overview</Link></>} />
            </Routes>
        </div>
    </div>;
}
