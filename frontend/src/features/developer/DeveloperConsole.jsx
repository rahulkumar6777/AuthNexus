import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Activity, ChevronRight, Folder, LayoutGrid, Mail, Settings2, Users } from "lucide-react";
import { Link, NavLink, Route, Routes, useNavigate, useParams } from "react-router";
import { Field, ErrorMessage, PrimaryButton } from "../../components/FormControls.jsx";
import { usePageTitle } from "../../components/usePageTitle.js";
import { sessionApi } from "../auth/services/sessionApi.js";
import { useAccountAction } from "../account/useAccountAction.js";
import { ConfirmAction, ConsoleNotice, ConsoleTitle, DeveloperTerms, WorkspaceSwitcher } from "./ConsoleUi.jsx";
import { confirmIdentity } from "../auth/services/passkeys.js";
import { useConsoleData } from "./useConsoleData.js";
import { ActivityPage, InvitationsPage, MembersPage, Overview, ProjectsPage, ProjectDetail, SettingsPage } from "./WorkspacePages.jsx";
import { ApplicationList, ApplicationRoute } from "./ApplicationPages.jsx";
import "./console.css";

const sections = [
    ["", "Overview", LayoutGrid], ["projects", "Projects", Folder], ["members", "Members", Users],
    ["invitations", "Invitations", Mail, "people"], ["activity", "Activity", Activity, "activity"],
    ["settings", "Settings", Settings2]
];
const mediaQuery = "(prefers-color-scheme: dark)";
const subscribeTheme = callback => {
    const media = window.matchMedia(mediaQuery);
    media.addEventListener("change", callback);
    return () => media.removeEventListener("change", callback);
};

function LegalGate({ identity, perform, onDone }) {
    const [accepted, setAccepted] = useState(false);
    const action = useAccountAction();
    return <div className="console-solo">
        <ConsoleTitle title="Review developer terms" description="Review the current terms before making changes in your workspaces." />
        <form className="form-stack" onSubmit={event => {
            event.preventDefault();
            if (!accepted) return;
            void action.run(async () => {
                await perform("/terms", { scope: "developer", method: "POST", data: { termsVersion: identity.terms.version } });
                onDone();
            });
        }}>
            <DeveloperTerms terms={identity.terms} accepted={accepted} setAccepted={setAccepted} />
            <ErrorMessage message={action.error} />
            <PrimaryButton pending={action.pending} disabled={!accepted}>Accept developer terms</PrimaryButton>
        </form>
    </div>;
}

function WorkspaceHome({ identity, perform, onCreated }) {
    const personalExists = identity.organizations.some(item => item.type === "personal");
    const [type, setType] = useState(!personalExists ? "personal" : "team");
    const [accepted, setAccepted] = useState(false);
    const action = useAccountAction();
    const navigate = useNavigate();
    const terms = identity.accepted ? null : identity.terms;

    function create(event) {
        event.preventDefault();
        if (terms && !accepted) return;
        const form = new FormData(event.currentTarget);
        void action.run(async () => {
            const team = type === "team";
            const result = await perform(team ? "/" : "/onboarding", {
                scope: team ? "organizations" : "developer", method: "POST",
                data: { name: form.get("name"), ...(team ? { slug: form.get("slug"), description: form.get("description") } : {}),
                    ...(terms ? { termsVersion: terms.version } : {}) }
            });
            onCreated();
            navigate(`/console/${result.organizationId}`);
        });
    }

    return <main className="console-home" id="main-content">
        <section>
            <ConsoleTitle title="Developer Console" description="Choose a workspace to organize projects and collaborate with your team." />
            <ul className="console-workspace-list">
                {identity.organizations.map(org => <li key={org.organizationId}>
                    <Link to={`/console/${org.organizationId}`}><span><strong>{org.name}</strong>
                        <small>{org.type === "personal" ? "Personal workspace" : "Team organization"} · {org.role}{org.status === "archived" && " · Archived"}</small>
                    </span><ChevronRight size={17} /></Link>
                </li>)}
                {!identity.organizations.length && <li className="console-empty">You don’t have a workspace yet.</li>}
            </ul>
        </section>
        <section className="console-create">
            <h2>Create a workspace</h2>
            <form className="form-stack" onSubmit={create}>
                <Field id="workspace-type" label="Workspace type">{attributes =>
                    <select {...attributes} value={type} onChange={event => setType(event.target.value)}>
                        {!personalExists && <option value="personal">Personal workspace</option>}
                        <option value="team">Team organization</option>
                    </select>}
                </Field>
                <Field id="workspace-name" label="Workspace name">{attributes =>
                    <input {...attributes} name="name" required minLength={2} maxLength={80} placeholder={type === "personal" ? "My workspace" : "Acme Studio"} />}
                </Field>
                {type === "team" && <>
                    <Field id="workspace-slug" label="Slug" hint="Use lowercase letters, numbers, and hyphens.">
                        {attributes => <input {...attributes} name="slug" required maxLength={63} placeholder="acme-studio" />}
                    </Field>
                    <Field id="workspace-description" label="Description">{attributes => <textarea {...attributes} name="description" maxLength={500} rows={3} />}</Field>
                </>}
                <DeveloperTerms terms={terms} accepted={accepted} setAccepted={setAccepted} />
                <ErrorMessage message={action.error} />
                <PrimaryButton pending={action.pending} disabled={Boolean(terms && !accepted)}>Create workspace</PrimaryButton>
            </form>
        </section>
    </main>;
}

function WorkspaceRoute(props) {
    const { organizationId } = useParams();
    return <Workspace key={organizationId} id={organizationId} {...props} />;
}

function Workspace({ id, identity, perform, onChange, onLogout }) {
    const resource = useConsoleData("organizations", `/${id}`);
    const reloadRef = useRef(resource.reload);
    useEffect(() => { reloadRef.current = resource.reload; }, [resource.reload]);
    useEffect(() => {
        const update = () => { if (!document.hidden) reloadRef.current(); };
        window.addEventListener("focus", update);
        const timer = window.setInterval(update, 30000);
        return () => { window.removeEventListener("focus", update); window.clearInterval(timer); };
    }, []);

    const accessLost = [403, 404].includes(resource.error?.status);
    useEffect(() => {
        if (accessLost) onChange();
    }, [accessLost, onChange]);

    function refresh() { resource.reload(); onChange(); }
    const scoped = async (...arguments_) => {
        try {
            return await perform(...arguments_);
        } catch (error) {
            if ([403, 404].includes(error.status) && error.code !== "REAUTH_REQUIRED") refresh();
            throw error;
        }
    };

    if (accessLost) return <main className="console-solo" id="main-content">
        <ConsoleTitle title="Workspace unavailable" description="You may have lost access or the workspace may no longer exist." />
        <Link className="text-link" to="/console">Back to workspaces</Link>
    </main>;

    return <ConsoleNotice resource={resource}>{organization => {
        const base = `/console/${id}`;
        const context = { organization, perform: scoped, refresh, onLogout };
        return <div className="console-workspace">
            <aside className="console-sidebar">
                <div className="console-workspace-label"><div className="console-workspace-icon">{organization.name.slice(0, 1).toUpperCase()}</div>
                    <div><strong>{organization.name}</strong><span>{organization.type === "personal" ? "Personal workspace" : "Team organization"}</span></div>
                </div>
                <nav aria-label="Workspace navigation">
                    {sections.filter(([, , , permission]) => !permission || organization.permissions.includes(permission))
                        .filter(([path]) => path !== "invitations" || organization.type === "team")
                        .map(([path, label, Icon]) => <NavLink key={path} to={path ? `${base}/${path}` : base} end={path !== "projects"}>
                            <Icon size={17} aria-hidden="true" />{label}
                        </NavLink>)}
                </nav>
            </aside>
            <main className="console-content" id="main-content" key={`${organization.role}:${organization.status}`}>
                <div className="console-breadcrumb"><Link to="/console">Workspaces</Link><ChevronRight size={13} aria-hidden="true" />
                    <span>{organization.name}</span></div>
                {organization.status === "archived" && <p className="console-banner" role="status">This workspace is archived. Projects and membership are read-only.</p>}
                {!identity.accepted && organization.status === "active" && <Link to="/console/terms" className="console-banner">Review developer terms to make workspace changes.</Link>}
                <Routes>
                    <Route index element={<Overview {...context} />} />
                    <Route path="projects" element={<ProjectsPage {...context} />} />
                    <Route path="projects/:projectId" element={<ProjectDetail {...context} />} />
                      <Route path="projects/:projectId/applications" element={<ApplicationList {...context} />} />
                      <Route path="projects/:projectId/applications/:applicationId/*" element={<ApplicationRoute {...context} />} />
                    <Route path="members" element={<MembersPage {...context} />} />
                    {organization.permissions.includes("people") && organization.type === "team" &&
                        <Route path="invitations" element={<InvitationsPage {...context} />} />}
                    {organization.permissions.includes("activity") && <Route path="activity" element={<ActivityPage {...context} />} />}
                    <Route path="settings" element={<SettingsPage {...context} />} />
                    <Route path="*" element={<ConsoleTitle title="Workspace section unavailable" />} />
                </Routes>
            </main>
        </div>;
    }}</ConsoleNotice>;
}

export default function DeveloperConsole() {
    const navigate = useNavigate();
    const [auth, setAuth] = useState(null);
    const [problem, setProblem] = useState(null);
    const [signout, setSignout] = useState(false);
    const [organizationId, setOrganizationId] = useState("");
    const channel = useRef(null);
    const sessionRequest = useRef(null);
    const dark = useSyncExternalStore(subscribeTheme, () => window.matchMedia(mediaQuery).matches);
    const identity = useConsoleData("developer", auth ? "/me" : null, auth?.user.userId);
    usePageTitle(auth && identity.data ? null : "Developer Console");

    const refresh = useCallback(async () => {
        sessionRequest.current?.abort();
        const controller = new AbortController();
        sessionRequest.current = controller;
        try {
            const current = await sessionApi.me(controller.signal);
            if (!controller.signal.aborted) {
                setAuth(current);
                setProblem(null);
            }
        } catch (error) {
            if (controller.signal.aborted) return;
            setAuth(null);
            if (error.status === 401) navigate("/login", { replace: true, state: { fromConsole: true } });
            else setProblem(error);
        }
    }, [navigate]);

    useEffect(() => {
        const recheck = () => { if (!document.hidden) void refresh(); };
        const hideAndRecheck = () => { setAuth(null); void refresh(); };
        const onPageShow = event => { if (event.persisted) hideAndRecheck(); };
        const initial = window.setTimeout(() => { void refresh(); }, 0);
        const poll = window.setInterval(recheck, 60000);
        const browserChannel = typeof BroadcastChannel === "function" ? new BroadcastChannel("identra-auth") : null;
        channel.current = browserChannel;
        if (browserChannel) browserChannel.onmessage = hideAndRecheck;
        window.addEventListener("focus", recheck);
        window.addEventListener("pageshow", onPageShow);
        return () => {
            sessionRequest.current?.abort();
            window.clearTimeout(initial);
            window.clearInterval(poll);
            window.removeEventListener("focus", recheck);
            window.removeEventListener("pageshow", onPageShow);
            browserChannel?.close();
        };
    }, [refresh]);

    const expiresAt = auth?.session.expiresAt;
    useEffect(() => {
        if (!expiresAt) return;
        const delay = Math.max(0, Math.min(Date.parse(expiresAt) - Date.now(), 2147483647));
        const timer = window.setTimeout(() => { setAuth(null); void refresh(); }, delay);
        return () => window.clearTimeout(timer);
    }, [expiresAt, refresh]);

    const perform = (path, options, password, factor) => {
        const task = async () => {
            let csrfToken = auth.csrfToken;
            try {
                if (password !== undefined || factor) {
                    const result = await confirmIdentity(csrfToken, password, factor);
                    csrfToken = result.csrfToken;
                    setAuth(current => current ? { ...current, csrfToken } : current);
                    channel.current?.postMessage("changed");
                }
                return await sessionApi.authenticated(path, { scope: "organizations", ...options, csrfToken });
            } catch (error) {
                if (error.message === "Sign in required" || error.message === "Invalid request verification") void refresh();
                throw error;
            }
        };
        return navigator.locks ? navigator.locks.request("identra-session", task) : task();
    };

    return <div className="auth-shell developer-shell" data-theme={auth?.user.preferences.theme === "dark" ||
        ((!auth || auth.user.preferences.theme === "system") && dark) ? "dark" : "light"}>
        <header className="console-header">
            <div className="console-header-left">
                <Link to="/console" className="console-wordmark"><img src="/favicon.svg" alt="" width="30" height="30" />Identra</Link>
                <span className="console-product">Developer Console</span>
            </div>
            <ActiveWorkspace onChange={setOrganizationId} />
            <div className="console-header-right">
                {identity.data?.organizations.length > 0 && <WorkspaceSwitcher organizations={identity.data.organizations}
                    current={identity.data.organizations.find(org => org.organizationId === organizationId)} />}
                {auth && <details className="console-account-menu">
                    <summary aria-label="Account menu">{Array.from(auth.user.name.trim())[0]?.toUpperCase() ?? "I"}</summary>
                    <div><strong>{auth.user.name}</strong><Link to="/account">Account Center</Link>
                        <button type="button" onClick={() => setSignout(true)}>Sign out</button></div>
                </details>}
            </div>
        </header>
        {!auth ? (problem ? <main className="console-solo"><ErrorMessage message={problem.message} />
            <button type="button" className="secondary-button" onClick={() => refresh()}>Retry</button></main>
            : <main className="console-solo" role="status">Checking your session…</main>)
            : <ConsoleNotice resource={identity}>{data => <Routes key={auth.user.userId}>
                <Route path="/console" element={<WorkspaceHome identity={data} perform={perform} onCreated={identity.reload} />} />
                <Route path="/console/terms" element={!data.accepted
                    ? <LegalGate identity={data} perform={perform} onDone={() => { identity.reload(); navigate("/console"); }} />
                    : <main className="console-solo"><ConsoleTitle title="Developer terms" description="Your developer terms are up to date." />
                        <Link className="text-link" to="/console">Back to workspaces</Link></main>} />
                <Route path="/console/:organizationId/*" element={<WorkspaceRoute identity={data} perform={perform} onChange={identity.reload} />} />
            </Routes>}</ConsoleNotice>}
        {auth && signout && <ConfirmAction perform={perform} onClose={() => setSignout(false)} action={{
            title: "Sign out of Identra?", description: "This browser session will end.", label: "Sign out", path: "/logout", scope: "auth",
            method: "POST", data: undefined, onDone: () => {
                sessionRequest.current?.abort();
                setAuth(null);
                channel.current?.postMessage("changed");
                navigate("/login", { replace: true });
            }
        }} />}
    </div>;
}

function ActiveWorkspace({ onChange }) {
    return <Routes>
        <Route path="/console/:organizationId/*" element={<WorkspaceMarker onChange={onChange} />} />
        <Route path="*" element={<WorkspaceMarker onChange={onChange} />} />
    </Routes>;
}

function WorkspaceMarker({ onChange }) {
    const { organizationId } = useParams();
    useEffect(() => { onChange(organizationId ?? ""); }, [organizationId, onChange]);
    return null;
}
