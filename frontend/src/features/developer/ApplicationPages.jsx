import { useEffect, useRef, useState } from "react";
import { ChevronRight, Copy, Plus } from "lucide-react";
import { Link, NavLink, Route, Routes, useNavigate, useParams } from "react-router";
import { ErrorMessage, Field, PrimaryButton } from "../../components/FormControls.jsx";
import { formatDate } from "../account/account-format.js";
import { useAccountAction, useUnsavedChanges } from "../account/useAccountAction.js";
import { ConfirmAction, ConsoleNotice, ConsoleTitle, MoreResults } from "./ConsoleUi.jsx";
import { useConsoleData, useConsolePage } from "./useConsoleData.js";

const types = {
    web: ["Web application", "A server-rendered or backend-supported app that can keep a secret."],
    spa: ["Single-page application", "A browser application using Authorization Code with PKCE."],
    native: ["Native application", "A mobile or desktop application using Authorization Code with PKCE."],
    machine: ["Machine-to-machine", "A backend service using client credentials without user sign-in."]
};
const labels = {
    application_created: "Application created", application_configuration_updated: "OAuth configuration updated",
    application_redirects_updated: "Redirect URIs updated", application_scopes_updated: "Scopes updated",
    application_branding_updated: "Branding updated", application_logo_uploaded: "Logo uploaded",
    application_logo_removed: "Logo removed", application_secret_generated: "Client secret generated",
    application_secret_rotated: "Client secret rotated", application_secret_revoked: "Client secret revoked",
    application_enabled: "Application enabled", application_disabled: "Application disabled",
    application_archived: "Application archived", application_restored: "Application restored"
};
const capitalize = value => value.charAt(0).toUpperCase() + value.slice(1);
const projectApi = (org, projectId) => `/${org.organizationId}/projects/${projectId}`;
const has = (org, permission) => org.permissions.includes(`application.${permission}`);

function Feedback({ action }) {
    return <><ErrorMessage message={action.error} />{action.message && <p role="status" className="console-saved">{action.message}</p>}</>;
}

function CreateApplication({ path, perform, onDone }) {
    const [type, setType] = useState("web");
    const action = useAccountAction();
    return <form className="form-stack console-editor" onSubmit={event => {
        event.preventDefault();
        const values = new FormData(event.currentTarget);
        const redirect = values.get("redirectUri")?.trim();
        void action.run(async () => onDone(await perform(path, { method: "POST", data: {
            name: values.get("name"), applicationType: type, environment: values.get("environment"),
            ...(redirect ? { redirectUris: [redirect] } : {})
        } })));
    }}>
        <Field id="app-name" label="Application name">{attrs =>
            <input {...attrs} name="name" required minLength={2} maxLength={80} autoComplete="off" />}</Field>
        <Field id="app-type" label="Application type" hint={types[type][1]}>{attrs =>
            <select {...attrs} value={type} onChange={event => setType(event.target.value)}>
                {Object.entries(types).map(([value, [label]]) => <option key={value} value={value}>{label}</option>)}
            </select>}</Field>
        <Field id="app-environment" label="Environment" hint="Create a separate client for production.">{attrs =>
            <select {...attrs} name="environment"><option value="development">Development</option><option value="production">Production</option></select>}</Field>
        {type !== "machine" && <Field id="app-redirect" label="Initial redirect URI (optional)" hint="You can add or edit callbacks after creating the application.">
            {attrs => <input {...attrs} name="redirectUri" type="text" inputMode="url" maxLength={1024} autoComplete="off" />}
        </Field>}
        <Feedback action={action} /><PrimaryButton pending={action.pending}>Create application</PrimaryButton>
    </form>;
}

export function ApplicationList({ organization, perform }) {
    const { projectId } = useParams();
    const navigate = useNavigate();
    const path = projectApi(organization, projectId);
    const project = useConsoleData("organizations", path);
    const applications = useConsolePage("organizations", `${path}/applications`);
    const [creating, setCreating] = useState(false);
    const route = `/console${path}`;
    return <ConsoleNotice resource={project}>{data => <>
        <p className="console-parent"><Link className="text-link" to={route}>{data.name}</Link></p>
        <ConsoleTitle title="Applications" description="Register clients for development and production.">
            {organization.status === "active" && data.status === "active" && has(organization, "create") &&
                <button className="secondary-button" type="button" onClick={() => setCreating(value => !value)}>
                    {!creating && <Plus size={16} aria-hidden="true" />}{creating ? "Cancel" : "New application"}
                </button>}
        </ConsoleTitle>
        {creating && <CreateApplication path={`${path}/applications`} perform={perform}
            onDone={result => navigate(`${route}/applications/${result.applicationId}`)} />}
        <ConsoleNotice resource={applications}>{() => applications.items.length ? <>
            <div className="console-table-wrap"><table className="console-table">
                <thead><tr><th>Application</th><th>Environment</th><th>Status</th></tr></thead>
                <tbody>{applications.items.map(app => <tr key={app.applicationId}>
                    <td><Link to={`${route}/applications/${app.applicationId}`}>{app.name}</Link>
                        <small>{types[app.applicationType][0]}</small></td>
                    <td>{capitalize(app.environment)}</td><td>{capitalize(app.status)}</td>
                </tr>)}</tbody>
            </table></div><MoreResults state={applications} />
        </> : <p className="console-empty">This project has no applications yet.</p>}</ConsoleNotice>
    </>}</ConsoleNotice>;
}

function CopyValue({ value, label }) {
    const [status, setStatus] = useState("");
    return <div className="application-copy">
        <code>{value}</code><button type="button" className="secondary-button" aria-label={`Copy ${label}`} onClick={async () => {
            try { await navigator.clipboard.writeText(value); setStatus("Copied."); }
            catch { setStatus("Select the value and copy it manually."); }
        }}><Copy size={15} aria-hidden="true" />Copy</button>
        <span role="status">{status}</span>
    </div>;
}

function ApplicationOverview({ app }) {
    const [discovery, setDiscovery] = useState(null);
    useEffect(() => {
        const controller = new AbortController();
        fetch("/.well-known/openid-configuration", { signal: controller.signal }).then(async response => {
            const data = response.ok ? await response.json() : null;
            if (!controller.signal.aborted) setDiscovery(data);
        }).catch(() => {});
        return () => controller.abort();
    }, []);
    const endpoints = discovery ? [
        ["Issuer", discovery.issuer], ["Discovery", discovery.issuer + "/.well-known/openid-configuration"],
        ["Authorization endpoint", discovery.authorization_endpoint], ["Token endpoint", discovery.token_endpoint],
        ["UserInfo endpoint", discovery.userinfo_endpoint], ["JWKS endpoint", discovery.jwks_uri]
    ] : [];
    return <>
        {app.applicationType === "machine" && <p className="console-banner">Machine-to-machine token issuance awaits resource-server permissions.</p>}
        {discovery && app.applicationType !== "machine" && <p className="console-banner">Use Authorization Code with PKCE S256 and a registered callback.</p>}
        <dl className="console-metrics">
            <div><dt>Type</dt><dd>{types[app.applicationType][0]}</dd></div>
            <div><dt>Environment</dt><dd>{capitalize(app.environment)}</dd></div>
            <div><dt>Status</dt><dd>{capitalize(app.status)}</dd></div>
            <div><dt>Client authentication</dt><dd><code>{app.tokenEndpointAuthMethod}</code></dd></div>
        </dl>
        <section className="console-section"><header><h2>Client ID</h2></header><CopyValue label="client ID" value={app.clientId} /></section>
        {app.redirectUris.length > 0 && <section className="console-section"><header><h2>Registered redirects</h2></header>
            <ul className="application-values">{app.redirectUris.map(uri => <li key={uri}><code>{uri}</code></li>)}</ul></section>}
        {app.allowedScopes.length > 0 && <section className="console-section"><header><h2>Allowed scopes</h2></header>
            <p><code>{app.allowedScopes.join(" ")}</code></p></section>}
        {endpoints.length > 0 && <section className="console-section"><header><h2>OpenID Connect endpoints</h2></header>
            <dl className="application-values">{endpoints.filter(([, value]) => typeof value === "string").map(([label, value]) =>
                <div key={label}><dt>{label}</dt><dd><CopyValue value={value} label={label} /></dd></div>
            )}</dl>
        </section>}
    </>;
}

function OneTimeSecret({ secret, close }) {
    const dialog = useRef(null);
    useEffect(() => {
        if (!dialog.current.open) dialog.current.showModal();
        const clearOnLeave = () => { dialog.current?.close(); close(); };
        window.addEventListener("pagehide", clearOnLeave);
        return () => window.removeEventListener("pagehide", clearOnLeave);
    }, [close]);
    return <dialog ref={dialog} className="legal-dialog console-dialog" aria-labelledby="application-secret-heading" onClose={close}>
        <h2 id="application-secret-heading">Copy your new client secret</h2>
        <p>Identra shows this value once. Save it in your server’s secret manager before closing this window.</p>
        <CopyValue label="client secret" value={secret} />
        <button type="button" className="secondary-button" onClick={() => dialog.current.close()}>Done</button>
    </dialog>;
}

function Credentials({ app, organization, path, perform, reload }) {
    const resource = useConsoleData("organizations", `${path}/credentials`);
    const [expires, setExpires] = useState("90");
    const [confirmation, setConfirmation] = useState(null);
    const [revealed, setRevealed] = useState("");
    return <>
        <section className="console-section"><header><h2>Client ID</h2></header><CopyValue label="client ID" value={app.clientId} /></section>
        <section className="console-section"><header><h2>Client secret</h2></header>
            {app.clientType === "public" ? <p>Public clients use PKCE and never have a client secret.</p>
                : !has(organization, "credentials") ? <p>Workspace owners and admins manage the client secret.</p>
                    : <ConsoleNotice resource={resource}>{({ credential }) => {
                        const active = credential?.status === "active";
                        const editable = app.parentActive && app.status !== "archived";
                        const finish = result => {
                            resource.reload();
                            reload();
                            if (result?.clientSecret) setRevealed(result.clientSecret);
                        };
                        return <>
                            <p>Keep client secrets on a trusted server. Use environment variables or a secret manager.</p>
                            {credential ? <dl className="console-metrics">
                                <div><dt>Credential</dt><dd>{credential.label}</dd></div>
                                <div><dt>Status</dt><dd>{capitalize(credential.status)}</dd></div>
                                <div><dt>Created</dt><dd>{formatDate(credential.createdAt)}</dd></div>
                                <div><dt>Expiration</dt><dd>{credential.expiresAt ? formatDate(credential.expiresAt) : "No expiry"}</dd></div>
                            </dl> : <p className="console-empty">No client secret has been generated.</p>}
                            {editable && <div className="application-credential-controls">
                                <Field id="application-secret-expiry" label="New secret expires after">{attrs =>
                                    <select {...attrs} value={expires} onChange={event => setExpires(event.target.value)}>
                                        <option value="30">30 days</option><option value="90">90 days</option><option value="365">365 days</option>
                                        <option value="">No expiry</option>
                                    </select>}</Field>
                                <button type="button" className="secondary-button" onClick={() => setConfirmation({
                                    title: active ? "Rotate client secret?" : "Generate a client secret?",
                                    description: active ? "The previous secret stops working immediately. Update your server with the replacement."
                                        : "You will see the new secret once. Store it securely.",
                                    label: active ? "Rotate secret" : "Generate secret", path: `${path}/credentials${active ? "/rotate" : ""}`,
                                    data: { confirmation: active ? "ROTATE" : "GENERATE", expiresInDays: expires ? Number(expires) : null,
                                        ...(active ? { previousCredentialId: credential.credentialId } : {}) }, onDone: finish
                                })}>{active ? "Rotate secret" : "Generate secret"}</button>
                                {credential && credential.status !== "revoked" && <button type="button" className="secondary-button danger-button"
                                    onClick={() => setConfirmation({
                                        title: "Revoke client secret?", description: "This secret will immediately become unusable.",
                                        path: `${path}/credentials/${credential.credentialId}`, method: "DELETE",
                                        label: "Revoke secret", danger: true, data: { confirmation: "REVOKE" }, onDone: finish
                                    })}>Revoke secret</button>}
                            </div>}
                        </>;
                    }}</ConsoleNotice>}
        </section>
        {confirmation && <ConfirmAction action={confirmation} onClose={() => setConfirmation(null)} perform={perform} />}
        {revealed && <OneTimeSecret secret={revealed} close={() => setRevealed("")} />}
    </>;
}

function UriList({ label, name, values, onChange, disabled }) {
    return <fieldset className="application-uri-list">
        <legend>{label}</legend>
        {!values.length && <p className="console-empty">No entries.</p>}
        {values.map((uri, index) => <div key={index} className="application-uri-row">
            <input type="text" inputMode="url" autoComplete="off" aria-label={`${name} ${index + 1}`} value={uri}
                disabled={disabled} maxLength={1024} required onChange={event =>
                    onChange(values.map((value, row) => row === index ? event.target.value : value))} />
            {!disabled && <button className="text-link" type="button" aria-label={`Remove ${name} ${index + 1}`}
                onClick={() => onChange(values.filter((_, row) => row !== index))}>Remove</button>}
        </div>)}
        {!disabled && values.length < 10 && <button className="secondary-button" type="button"
            onClick={() => onChange([...values, ""])}>Add {name}</button>}
    </fieldset>;
}

function Configuration({ app, organization, path, perform, reload }) {
    const initial = {
        redirectUris: app.redirectUris, postLogoutRedirectUris: app.postLogoutRedirectUris,
        allowedOrigins: app.allowedOrigins, allowedScopes: app.allowedScopes, refreshTokens: app.refreshTokens
    };
    const [form, setForm] = useState(initial);
    const [confirmation, setConfirmation] = useState(null);
    const registry = useConsoleData("developer", app.applicationType === "machine" ? null : "/scopes");
    const changed = JSON.stringify(form) !== JSON.stringify(initial);
    const editable = app.parentActive && app.status !== "archived" && has(organization, "update");
    useUnsavedChanges(editable && changed);
    const change = (key, value) => setForm(previous => ({ ...previous, [key]: value }));
    return <>
        <dl className="console-metrics">
            <div><dt>Grant types</dt><dd><code>{app.grantTypes.join(", ")}</code></dd></div>
            <div><dt>PKCE</dt><dd>{app.pkce ? "S256 required" : "No interactive flow"}</dd></div>
            <div><dt>Client authentication</dt><dd><code>{app.tokenEndpointAuthMethod}</code></dd></div>
        </dl>
        {app.applicationType === "machine" ? <p>Machine-to-machine applications use the client credentials grant with no redirects or user identity scopes.</p>
            : <form className="form-stack application-configuration" onSubmit={event => {
                event.preventDefault();
                setConfirmation({
                    title: "Save OAuth configuration?", description: "The updated values replace the application's registered redirects and permissions.",
                    label: "Save configuration", path: `${path}/configuration`, method: "PATCH",
                    data: { ...form, version: app.configurationVersion }, onDone: reload
                });
            }}>
                <p>Register exact callback URLs. Production web clients require HTTPS. Native clients can also register a reverse-domain scheme or a literal loopback address.</p>
                <UriList label="Authorization redirects" name="redirect URI" values={form.redirectUris}
                    onChange={value => change("redirectUris", value)} disabled={!editable} />
                <UriList label="Post-logout redirects" name="logout URI" values={form.postLogoutRedirectUris}
                    onChange={value => change("postLogoutRedirectUris", value)} disabled={!editable} />
                {app.applicationType === "spa" && <UriList label="Allowed web origins" name="origin" values={form.allowedOrigins}
                    onChange={value => change("allowedOrigins", value)} disabled={!editable} />}
                <fieldset className="application-uri-list"><legend>Permissions</legend>
                    <label className="console-terms"><input type="checkbox" checked={form.refreshTokens} disabled={!editable}
                        onChange={event => setForm(previous => ({ ...previous, refreshTokens: event.target.checked,
                            allowedScopes: event.target.checked ? previous.allowedScopes : previous.allowedScopes.filter(scope => scope !== "offline_access")
                        }))} /><span>Allow the refresh token grant</span></label>
                    <ConsoleNotice resource={registry}>{items => items.map(scope => <label key={scope.name} className="console-terms application-scope">
                        <input type="checkbox" checked={form.allowedScopes.includes(scope.name)}
                            disabled={!editable || scope.name === "openid" || (scope.name === "offline_access" && !form.refreshTokens)}
                            onChange={event => change("allowedScopes", event.target.checked ? [...form.allowedScopes, scope.name]
                                : form.allowedScopes.filter(value => value !== scope.name))} />
                        <span><code>{scope.name}</code><small>{scope.description}</small></span>
                    </label>)}</ConsoleNotice>
                </fieldset>
                {editable && <PrimaryButton disabled={!changed || !registry.data}>Review and save</PrimaryButton>}
            </form>}
        {confirmation && <ConfirmAction action={confirmation} onClose={() => setConfirmation(null)} perform={perform} />}
    </>;
}

function Branding({ app, organization, path, perform, reload }) {
    const action = useAccountAction();
    const imageAction = useAccountAction();
    const [file, setFile] = useState(null);
    const editable = app.parentActive && app.status !== "archived" && has(organization, "branding.update");
    const fields = [
        ["homepage", "Homepage", "url"], ["privacyPolicy", "Privacy policy", "url"],
        ["termsOfService", "Terms of service", "url"], ["supportEmail", "Support email", "email"]
    ];
    return <>
        <section className="console-section"><header><h2>Application logo</h2></header>
            <div className="application-logo-row">
                {app.logoUrl && <img src={app.logoUrl} alt="Application logo" width="64" height="64" />}
                <p>JPEG, PNG or WebP, up to 2 MB.</p>
            </div>
            {editable && <div className="console-actions">
                <label className="secondary-button settings-file">Choose logo<input type="file" accept="image/jpeg,image/png,image/webp"
                    onChange={event => { setFile(event.target.files[0] ?? null); event.target.value = ""; }} /></label>
                {file ? <button type="button" className="secondary-button" disabled={imageAction.pending} onClick={() =>
                    imageAction.run(async () => {
                        if (file.size > 2 * 1024 * 1024) throw new Error("Choose an image no larger than 2 MB.");
                        await perform(`${path}/logo`, { method: "POST", raw: file });
                        setFile(null);
                        imageAction.setMessage("Logo saved.");
                        reload();
                    })}>Save logo</button> : app.logoUrl && <button type="button" className="secondary-button" disabled={imageAction.pending}
                    onClick={() => imageAction.run(async () => {
                        await perform(`${path}/logo`, { method: "DELETE" });
                        imageAction.setMessage("Logo removed.");
                        reload();
                    })}>Remove logo</button>}
                {file && <small>{file.name}</small>}
            </div>}
            <Feedback action={imageAction} />
        </section>
        <section className="console-section"><header><h2>Display information</h2></header>
            <form key={app.configurationVersion} className="form-stack console-editor" onSubmit={event => {
                event.preventDefault();
                const values = new FormData(event.currentTarget);
                void action.run(async () => {
                    const data = Object.fromEntries(fields.map(([field]) => [field, values.get(field).trim() || null]));
                    await perform(`${path}/branding`, { method: "PATCH", data: {
                        ...data, name: values.get("name"), description: values.get("description"), version: app.configurationVersion
                    } });
                    action.setMessage("Branding saved.");
                    reload();
                });
            }}>
                <Field id="branding-name" label="Display name">{attrs =>
                    <input {...attrs} name="name" defaultValue={app.name} required minLength={2} maxLength={80} readOnly={!editable} />}</Field>
                <Field id="branding-description" label="Description">{attrs =>
                    <textarea {...attrs} name="description" defaultValue={app.description} maxLength={500} rows={3} readOnly={!editable} />}</Field>
                {fields.map(([key, label, type]) => <Field key={key} id={`branding-${key}`} label={label}>{attrs =>
                    <input {...attrs} name={key} type={type} defaultValue={app[key]} maxLength={type === "email" ? 254 : 1024}
                        readOnly={!editable} />}</Field>)}
                <Feedback action={action} />
                {editable && <PrimaryButton pending={action.pending}>Save branding</PrimaryButton>}
            </form>
        </section>
    </>;
}

function ApplicationActivity({ path }) {
    const resource = useConsolePage("organizations", `${path}/activity`);
    return <section className="console-section"><header><h2>Application activity</h2></header>
        <ConsoleNotice resource={resource}>{() => resource.items.length ? <>
            <ul className="console-events">{resource.items.map(event => <li key={event.eventId}>
                <strong>{labels[event.action] ?? "Application updated"}</strong>
                <time dateTime={event.at}>{formatDate(event.at)}</time>
            </li>)}</ul><MoreResults state={resource} />
        </> : <p className="console-empty">No application activity yet.</p>}</ConsoleNotice>
    </section>;
}

const lifecycleDescriptions = {
    enable: "The application becomes eligible when the OAuth service is available and its parent resources are active.",
    disable: "The application becomes ineligible. Its configuration and client secret are retained.",
    archive: "Archiving makes this application read-only and revokes its client secret.",
    restore: "The application returns in a disabled state. Confidential clients need a new secret before enabling."
};

function ApplicationSettings({ app, organization, path, perform, reload }) {
    const [confirmation, setConfirmation] = useState(null);
    const actions = app.status === "archived" ? ["restore"] : [app.status === "active" ? "disable" : "enable", "archive"];
    return <section className="console-section"><header><h2>Application lifecycle</h2></header>
        <p>Current status <strong>{capitalize(app.status)}</strong></p>
        {app.parentActive && has(organization, "lifecycle") ? <div className="console-actions">
            {actions.map(action => <button key={action} type="button"
                className={action === "archive" ? "secondary-button danger-button" : "secondary-button"}
                onClick={() => setConfirmation({
                    title: `${capitalize(action)} application?`, description: lifecycleDescriptions[action],
                    label: `${capitalize(action)} application`, path: `${path}/${action}`, danger: action === "archive" || action === "disable",
                    data: { confirmation: action.toUpperCase() }, onDone: reload
                })}>{capitalize(action)} application</button>)}
        </div> : <p>Lifecycle controls require an active workspace and project and an owner or admin role.</p>}
        {confirmation && <ConfirmAction action={confirmation} onClose={() => setConfirmation(null)} perform={perform} />}
    </section>;
}

export function ApplicationRoute(props) {
    const { projectId, applicationId } = useParams();
    return <ApplicationDetail key={`${projectId}:${applicationId}`} projectId={projectId} applicationId={applicationId} {...props} />;
}

function ApplicationDetail({ organization, projectId, applicationId, perform }) {
    const base = `${projectApi(organization, projectId)}/applications`;
    const path = `${base}/${applicationId}`;
    const resource = useConsoleData("organizations", path);
    const to = `/console${path}`;
    const canSeeActivity = organization.permissions.includes("activity");
    const tabs = [["", "Overview"], ["credentials", "Credentials"], ["configuration", "OAuth configuration"],
        ["branding", "Branding"], ...(canSeeActivity ? [["activity", "Activity"]] : []), ["settings", "Settings"]];
    return <ConsoleNotice resource={resource}>{app => {
        const context = { app, organization, path, perform, reload: resource.reload };
        return <>
            <div className="console-breadcrumb"><Link to={`/console${projectApi(organization, projectId)}`}>{app.projectName}</Link>
                <ChevronRight size={13} aria-hidden="true" /><Link to={`/console${base}`}>Applications</Link></div>
            <ConsoleTitle title={app.name} description={app.description || types[app.applicationType][0]} />
            {!app.parentActive && <p className="console-banner">The parent workspace or project is archived. This application is read-only.</p>}
            <nav aria-label="Application navigation" className="application-tabs">
                {tabs.map(([tab, label]) => <NavLink key={tab} to={tab ? `${to}/${tab}` : to} end>{label}</NavLink>)}
            </nav>
            <Routes>
                <Route index element={<ApplicationOverview app={app} />} />
                <Route path="credentials" element={<Credentials {...context} />} />
                <Route path="configuration" element={<Configuration key={app.configurationVersion} {...context} />} />
                <Route path="branding" element={<Branding {...context} />} />
                {canSeeActivity && <Route path="activity" element={<ApplicationActivity path={path} />} />}
                <Route path="settings" element={<ApplicationSettings {...context} />} />
                <Route path="*" element={<p className="console-empty">Application section unavailable.</p>} />
            </Routes>
        </>;
    }}</ConsoleNotice>;
}
