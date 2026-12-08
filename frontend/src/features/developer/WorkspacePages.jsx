import { useState } from "react";
import { ArrowUpRight, Plus, Search } from "lucide-react";
import { Link, useNavigate, useParams } from "react-router";
import { ErrorMessage, Field, PrimaryButton } from "../../components/FormControls.jsx";
import { formatDate } from "../account/account-format.js";
import { useAccountAction } from "../account/useAccountAction.js";
import { ConfirmAction, ConsoleNotice, ConsoleTitle, MoreResults } from "./ConsoleUi.jsx";
import { useConsoleData, useConsolePage } from "./useConsoleData.js";

const organizationPath = org => `/${org.organizationId}`;
const can = (org, permission) => org.permissions.includes(permission);
const writable = (org, permission) => org.status === "active" && can(org, permission);
const filter = (name, value) => value ? new URLSearchParams({ [name]: value }).toString() : "";
const humanize = value => value.replaceAll("_", " ").replace(/^./, text => text.toUpperCase());

function SearchForm({ value, onSearch, label }) {
    const [draft, setDraft] = useState(value);
    return <form className="console-search" role="search" onSubmit={event => { event.preventDefault(); onSearch(draft.trim()); }}>
        <label className="sr-only" htmlFor="console-search">{label}</label><Search size={16} aria-hidden="true" />
        <input id="console-search" type="search" value={draft} placeholder={label} maxLength={64}
            onChange={event => { setDraft(event.target.value); if (!event.target.value) onSearch(""); }} />
        <button className="secondary-button" type="submit">Search</button>
    </form>;
}

function ActionDialog({ action, setAction, perform }) {
    return action && <ConfirmAction action={action} onClose={() => setAction(null)} perform={perform} />;
}

function WorkspaceForm({ initial, onSave, button, includeSlug = true }) {
    const action = useAccountAction();

    return <form className="form-stack console-editor" onSubmit={event => {
        event.preventDefault();
        const data = Object.fromEntries(new FormData(event.currentTarget));
        void action.run(async () => { await onSave(data); action.setMessage("Saved."); });
    }}>
        <Field id="editor-name" label="Name">{attrs =>
            <input {...attrs} name="name" defaultValue={initial?.name} minLength={2} maxLength={80} required />}
        </Field>
        {includeSlug && <Field id="editor-slug" label="Slug" hint="Lowercase letters, numbers, and hyphens.">
            {attrs => <input {...attrs} name="slug" defaultValue={initial?.slug} maxLength={63} required />}
        </Field>}
        <Field id="editor-description" label="Description">{attrs =>
            <textarea {...attrs} name="description" defaultValue={initial?.description} rows={4} maxLength={500} />}
        </Field>
        <ErrorMessage message={action.error} />
        {action.message && <p role="status" className="console-saved">{action.message}</p>}
        <PrimaryButton pending={action.pending}>{button}</PrimaryButton>
    </form>;
}

export function Overview({ organization }) {
    const routes = `/console/${organization.organizationId}`;
    return <>
        <ConsoleTitle title={organization.name} description={organization.description || "Manage projects and access for this workspace."} />
        <dl className="console-metrics">
            <div><dt>Your role</dt><dd>{humanize(organization.role)}</dd></div>
            <div><dt>Active projects</dt><dd>{organization.counts.projects}</dd></div>
            <div><dt>Members</dt><dd>{organization.counts.members}</dd></div>
            {organization.type === "team" && organization.counts.pendingInvitations !== undefined &&
                <div><dt>Pending invitations</dt><dd>{organization.counts.pendingInvitations}</dd></div>}
        </dl>
        <div className="console-link-rows">
            <Link to={`${routes}/projects`}><span><strong>Projects</strong><small>Review and organize the projects in this workspace.</small></span><ArrowUpRight size={16} /></Link>
            {organization.type === "team" && writable(organization, "people") &&
                <Link to={`${routes}/invitations`}><span><strong>Invite your team</strong><small>Send a workspace invitation with an assigned role.</small></span><ArrowUpRight size={16} /></Link>}
            {organization.transfer?.incoming && <Link to={`${routes}/settings`}>
                <span><strong>Review ownership transfer</strong><small>A transfer is awaiting your confirmation.</small></span><ArrowUpRight size={16} />
            </Link>}
        </div>
        {can(organization, "activity") && <section className="console-section">
            <header><h2>Recent activity</h2><Link className="text-link" to={`${routes}/activity`}>View history</Link></header>
            <ActivityList organization={organization} compact />
        </section>}
    </>;
}

export function ProjectsPage({ organization, perform, refresh }) {
    const [search, setSearch] = useState("");
    const [adding, setAdding] = useState(false);
    const navigate = useNavigate();
    const path = organizationPath(organization) + "/projects";
    const state = useConsolePage("organizations", path, filter("q", search));

    return <>
        <ConsoleTitle title="Projects" description="Projects keep resources organized within this workspace.">
            {writable(organization, "projects") && <button type="button" className="secondary-button" onClick={() => setAdding(!adding)}>
                {!adding && <Plus size={16} />} {adding ? "Cancel" : "New project"}
            </button>}
        </ConsoleTitle>
        {adding && <WorkspaceForm button="Create project" onSave={async data => {
            const result = await perform(path, { method: "POST", data });
            refresh();
            navigate(`/console/${organization.organizationId}/projects/${result.projectId}`);
        }} />}
        <SearchForm value={search} onSearch={setSearch} label="Search projects" />
        <ConsoleNotice resource={state}>{() => state.items.length ? <>
            <div className="console-table-wrap"><table className="console-table">
                <thead><tr><th>Project</th><th>Status</th><th>Updated</th></tr></thead>
                <tbody>{state.items.map(project => <tr key={project.projectId}>
                    <td><Link to={`/console/${organization.organizationId}/projects/${project.projectId}`}>{project.name}</Link>
                        <small>{project.slug}</small></td><td>{humanize(project.status)}</td><td>{formatDate(project.updatedAt)}</td>
                </tr>)}</tbody>
            </table></div>
            <MoreResults state={state} />
        </> : <p className="console-empty">{search ? "No matching projects." : "No projects yet."}</p>}</ConsoleNotice>
    </>;
}

export function ProjectDetail({ organization, perform, refresh }) {
    const { projectId } = useParams();
    const path = organizationPath(organization) + "/projects/" + projectId;
    const resource = useConsoleData("organizations", path);
    const [action, setAction] = useState(null);
    return <ConsoleNotice resource={resource}>{project => {
        const archive = project.status === "active";
        const word = archive ? "ARCHIVE" : "RESTORE";
        return <>
            <p className="console-parent"><Link className="text-link" to={`/console/${organization.organizationId}/projects`}>All projects</Link></p>
            <ConsoleTitle title={project.name} description={project.description || "Project details and settings."} />
            <div className="console-link-rows">
                <Link to={`/console/${organization.organizationId}/projects/${projectId}/applications`}>
                    <span><strong>Applications</strong><small>Manage OAuth clients and configuration for this project.</small></span>
                    <ArrowUpRight size={16} aria-hidden="true" />
                </Link>
            </div>
            <dl className="console-metrics">
                <div><dt>Slug</dt><dd>{project.slug}</dd></div><div><dt>Status</dt><dd>{humanize(project.status)}</dd></div>
                <div><dt>Created</dt><dd>{formatDate(project.createdAt)}</dd></div>
            </dl>
            {project.status === "active" && writable(organization, "projects") && <section className="console-section">
                <header><h2>Project settings</h2></header>
                <WorkspaceForm key={project.updatedAt} initial={project} button="Save project" onSave={async data => {
                    await perform(path, { method: "PATCH", data });
                    resource.reload();
                    refresh();
                }} />
            </section>}
            {writable(organization, "projectLifecycle") && <section className="console-section">
                <header><h2>Project lifecycle</h2></header>
                <button className={archive ? "secondary-button danger-button" : "secondary-button"} type="button" onClick={() =>
                    setAction({
                        path: `${path}/${word.toLowerCase()}`, data: { confirmation: word }, danger: archive,
                        title: archive ? "Archive this project?" : "Restore this project?",
                        description: archive ? "This project will become read-only. Its activity stays available." : "Workspace members with project permissions will be able to update this project again.",
                        label: archive ? "Archive project" : "Restore project",
                        onDone: () => { resource.reload(); refresh(); }
                    })}>{archive ? "Archive project" : "Restore project"}</button>
            </section>}
            {can(organization, "activity") && <section className="console-section">
                <header><h2>Project activity</h2></header>
                <ActivityList key={project.updatedAt} organization={organization} projectId={projectId} />
            </section>}
            <ActionDialog action={action} setAction={setAction} perform={perform} />
        </>;
    }}</ConsoleNotice>;
}

export function MembersPage({ organization, perform, refresh }) {
    const [search, setSearch] = useState("");
    const [action, setAction] = useState(null);
    const path = organizationPath(organization);
    const state = useConsolePage("organizations", path + "/members", filter("q", search));
    const reload = () => { state.reload(); refresh(); };
    return <>
        <ConsoleTitle title="Members" description="Review who can access this workspace and what they can do.">
            {organization.type === "team" && writable(organization, "people") &&
                <Link className="secondary-button" to={`/console/${organization.organizationId}/invitations`}>
                    <Plus size={16} /> Invite member
                </Link>}
        </ConsoleTitle>
        <SearchForm value={search} onSearch={setSearch} label="Search members" />
        <ConsoleNotice resource={state}>{() => state.items.length ? <>
            <div className="console-table-wrap"><table className="console-table">
                <thead><tr><th>Member</th><th>Role</th><th>Status</th><th>Joined</th><th>Actions</th></tr></thead>
                <tbody>{state.items.map(member => <tr key={member.memberId}>
                    <td><strong>{member.name}</strong>{member.username && <small>@{member.username}</small>}
                        {member.current && <small>You</small>}</td><td>{humanize(member.role)}</td>
                    <td>{humanize(member.status)}</td><td>{formatDate(member.joinedAt)}</td>
                    <td><div className="console-row-actions">
                        {member.manageable && writable(organization, "people") && <>
                            <select aria-label={`Role for ${member.name}`} value={member.role} onChange={event =>
                                setAction({ path: `${path}/members/${member.memberId}`, method: "PATCH",
                                    data: { role: event.target.value }, title: "Change member role?",
                                    description: `Change ${member.name} to ${event.target.value}. Their permissions update immediately.`,
                                    label: "Change role", onDone: reload })}>
                                {organization.assignableRoles.map(role => <option key={role} value={role}>{humanize(role)}</option>)}
                            </select>
                            <button type="button" className="text-link danger-button" aria-label={`Remove ${member.name}`} onClick={() =>
                                setAction({ path: `${path}/members/${member.memberId}`, method: "DELETE",
                                    title: "Remove this member?", description: `${member.name} will lose access to this workspace.`,
                                    danger: true, label: "Remove member", onDone: reload })}>Remove</button>
                        </>}
                        {organization.type === "team" && organization.role === "owner" && !member.current && member.status === "active" &&
                            <button type="button" className="text-link" aria-label={`Offer ownership to ${member.name}`} onClick={() =>
                                setAction({
                                    path: `${path}/ownership/transfer`, data: { memberId: member.memberId, confirmation: "TRANSFER" },
                                    title: "Offer workspace ownership?", description: `${member.name} must accept. You’ll become an admin once the transfer is accepted.`,
                                    label: "Offer ownership", onDone: reload
                                })}>Transfer</button>}
                    </div></td>
                </tr>)}</tbody>
            </table></div>
            <MoreResults state={state} />
        </> : <p className="console-empty">No matching members.</p>}</ConsoleNotice>
        {organization.transfer && <Link className="text-link" to={`/console/${organization.organizationId}/settings`}>Manage pending ownership transfer</Link>}
        <ActionDialog action={action} setAction={setAction} perform={perform} />
    </>;
}

export function InvitationsPage({ organization, perform, refresh }) {
    const path = organizationPath(organization) + "/invitations";
    const resource = useConsoleData("organizations", path);
    const [action, setAction] = useState(null);
    const [status, setStatus] = useState("");
    const reload = result => {
        setStatus(result ? (result.delivered ? "Invitation sent." : "Invitation created. Delivery could not be confirmed. Resend after the cooldown.") : "Invitation canceled.");
        resource.reload();
        refresh();
    };
    return <>
        <ConsoleTitle title="Invitations" description="Pending invitations must be accepted from the intended verified account." />
        {writable(organization, "people") && <form className="form-stack console-editor" onSubmit={event => {
            event.preventDefault();
            const data = Object.fromEntries(new FormData(event.currentTarget));
            setAction({ path, data, title: "Send this invitation?", description: `Invite ${data.email} as ${data.role}.`, label: "Send invitation", onDone: reload });
        }}>
            <Field id="invite-email" label="Email address">{attrs => <input {...attrs} type="email" name="email" required />}</Field>
            <Field id="invite-role" label="Workspace role">{attrs => <select {...attrs} name="role" defaultValue="viewer">
                {organization.assignableRoles.map(role => <option key={role} value={role}>{humanize(role)}</option>)}
            </select>}</Field>
            <PrimaryButton>Review invitation</PrimaryButton>
        </form>}
        {status && <p className="console-saved" role="status">{status}</p>}
        <ConsoleNotice resource={resource}>{items => items.length ? <div className="console-table-wrap"><table className="console-table">
            <thead><tr><th>Email</th><th>Role</th><th>Expires</th><th>Actions</th></tr></thead>
            <tbody>{items.map(item => <tr key={item.invitationId}>
                <td>{item.email}</td><td>{humanize(item.role)}</td><td>{formatDate(item.expiresAt)}</td>
                <td><div className="console-row-actions">
                    {organization.assignableRoles.includes(item.role) && writable(organization, "people") && <>
                        <button type="button" className="text-link" onClick={() => setAction({
                            path: `${path}/${item.invitationId}/resend`, title: "Resend invitation?",
                            description: "The previous invitation link will stop working.", label: "Resend", onDone: reload
                        })}>Resend</button>
                        <button type="button" className="text-link danger-button" onClick={() => setAction({
                            path: `${path}/${item.invitationId}`, method: "DELETE", title: "Cancel invitation?",
                            description: "The recipient will no longer be able to accept it.", label: "Cancel invitation", danger: true, onDone: reload
                        })}>Cancel</button>
                    </>}
                </div></td>
            </tr>)}</tbody>
        </table></div> : <p className="console-empty">No pending invitations.</p>}</ConsoleNotice>
        <ActionDialog action={action} setAction={setAction} perform={perform} />
    </>;
}

function ActivityList({ organization, compact, projectId }) {
    const [type, setType] = useState("");
    const query = projectId ? filter("projectId", projectId) : filter("type", type);
    const state = useConsolePage("organizations", organizationPath(organization) + "/activity", query);
    return <>
        {!compact && !projectId && <div className="console-filter"><label htmlFor="activity-type">Filter by resource</label>
            <select id="activity-type" value={type} onChange={event => setType(event.target.value)}>
                <option value="">All activity</option>
                {["organization", "project", "membership", "invitation", "application"].map(item => <option value={item} key={item}>{humanize(item)}</option>)}
            </select>
        </div>}
        <ConsoleNotice resource={state}>{() => state.items.length ? <>
            <ul className="console-events">{(compact ? state.items.slice(0, 4) : state.items).map(event => <li key={event.eventId}>
                <div><strong>{humanize(event.action)}</strong><small>{humanize(event.resourceType)}{event.role && ` · ${event.role}`}</small></div>
                <time dateTime={event.at}>{formatDate(event.at)}</time>
            </li>)}</ul>
            {!compact && <MoreResults state={state} />}
        </> : <p className="console-empty">No activity matches this view.</p>}</ConsoleNotice>
    </>;
}

export function ActivityPage({ organization }) {
    return <><ConsoleTitle title="Activity" description="Review changes made within this workspace." /><ActivityList organization={organization} /></>;
}

export function SettingsPage({ organization, perform, refresh }) {
    const [action, setAction] = useState(null);
    const navigate = useNavigate();
    const path = organizationPath(organization);
    const archive = organization.status === "active";
    return <>
        <ConsoleTitle title="Workspace settings" description="Manage workspace information, ownership and lifecycle." />
        <section className="console-section">
            <header><h2>Workspace profile</h2></header>
            {writable(organization, "settings") ? <WorkspaceForm initial={organization} button="Save workspace"
                includeSlug={organization.role === "owner" && organization.type === "team"}
                onSave={async data => { await perform(path, { method: "PATCH", data }); refresh(); }} />
                : <dl className="console-metrics"><div><dt>Name</dt><dd>{organization.name}</dd></div>
                    <div><dt>Slug</dt><dd>{organization.slug}</dd></div><div><dt>Status</dt><dd>{humanize(organization.status)}</dd></div></dl>}
        </section>
        {organization.type === "team" && (organization.role === "owner" || organization.transfer) &&
            <section className="console-section"><header><h2>Ownership</h2></header>
                {organization.transfer ? <>
                    <p>{organization.transfer.incoming ? "The current owner offered this workspace to you." : "The intended recipient must accept before ownership changes."}</p>
                    <p>Offer expires {formatDate(organization.transfer.expiresAt)}.</p>
                    <div className="console-actions">
                        {organization.transfer.incoming && <button type="button" className="secondary-button" onClick={() => setAction({
                            path: `${path}/ownership/accept`, data: { confirmation: "ACCEPT" },
                            title: "Accept workspace ownership?", description: "You’ll become responsible for access and lifecycle decisions for this workspace.",
                            label: "Accept ownership", onDone: refresh
                        })}>Accept ownership</button>}
                        <button type="button" className="secondary-button" onClick={() => setAction({
                            path: `${path}/ownership/transfer`, method: "DELETE", title: "Cancel this transfer?",
                            description: "The current owner will keep ownership.", label: "Cancel transfer", onDone: refresh
                        })}>Cancel transfer</button>
                    </div>
                </> : <Link className="text-link" to={`/console/${organization.organizationId}/members`}>Choose a member to offer ownership</Link>}
            </section>}
        {can(organization, "lifecycle") && <section className="console-section">
            <header><h2>Workspace lifecycle</h2></header>
            <button type="button" className={archive ? "secondary-button danger-button" : "secondary-button"} onClick={() => setAction({
                path: `${path}/${archive ? "archive" : "restore"}`, data: { confirmation: archive ? "ARCHIVE" : "RESTORE" },
                title: archive ? "Archive this workspace?" : "Restore this workspace?",
                description: archive ? "Projects and membership become read-only, and pending invitations and ownership offers are canceled."
                    : "Members will regain the management permissions allowed by their roles.",
                label: archive ? "Archive workspace" : "Restore workspace", danger: archive, onDone: refresh
            })}>{archive ? "Archive workspace" : "Restore workspace"}</button>
        </section>}
        {organization.role !== "owner" && <section className="console-section">
            <header><h2>Leave workspace</h2></header>
            <button type="button" className="secondary-button danger-button" onClick={() => setAction({
                path: `${path}/leave`, data: { confirmation: "LEAVE" },
                title: "Leave this workspace?", description: "You’ll lose access. An authorized member can invite you again.",
                label: "Leave workspace", danger: true, onDone: () => { refresh(); navigate("/console", { replace: true }); }
            })}>Leave workspace</button>
        </section>}
        <ActionDialog action={action} setAction={setAction} perform={perform} />
    </>;
}
