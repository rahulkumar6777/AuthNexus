import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, ChevronDown, Plus } from "lucide-react";
import { Link } from "react-router";
import { ErrorMessage, Field } from "../../components/FormControls.jsx";
import { usePageTitle } from "../../components/usePageTitle.js";
import FactorFields from "../auth/components/FactorFields.jsx";
import { factorFrom, factorMethod } from "../auth/services/factorFields.js";

export function ConsoleNotice({ resource, children }) {
    if (resource.error) return <div className="console-empty"><ErrorMessage message={resource.error.message} />
        <button type="button" className="secondary-button" onClick={resource.reload}>Retry</button></div>;
    if (!resource.data) return <p className="console-empty" role="status">Loading workspace data…</p>;
    return children(resource.data);
}

export function ConsoleTitle({ title, description, children, browserTitle = title }) {
    usePageTitle(browserTitle);
    return <header className="console-title"><div><h1>{title}</h1>{description && <p>{description}</p>}</div>{children}</header>;
}

export function WorkspaceSwitcher({ organizations, current }) {
    const details = useRef(null);
    const [search, setSearch] = useState("");
    const matches = organizations.filter(org => `${org.name} ${org.slug}`.toLowerCase().includes(search.trim().toLowerCase()));

    return <details ref={details} className="console-switcher" onKeyDown={event => {
        if (event.key === "Escape") {
            details.current.open = false;
            details.current.querySelector("summary").focus();
        }
    }}>
        <summary><span>{current?.name ?? "Choose workspace"}</span><ChevronDown size={15} aria-hidden="true" /></summary>
        <div className="console-switcher-panel">
            <label htmlFor="workspace-search">Search workspaces</label>
            <input id="workspace-search" type="search" placeholder="Search by name" value={search} onChange={event => setSearch(event.target.value)} />
            <div className="console-switcher-options">
                {matches.map(org => <Link key={org.organizationId} to={`/console/${org.organizationId}`}
                    aria-current={current?.organizationId === org.organizationId ? "page" : undefined}
                    onClick={() => { details.current.open = false; setSearch(""); }}>
                    <strong>{org.name}</strong><small>{org.type === "personal" ? "Personal" : "Team"} · {org.role}{org.status === "archived" && " · Archived"}</small>
                </Link>)}
                {!matches.length && <p>No matching workspaces.</p>}
            </div>
            <Link to="/console" className="console-create-link" onClick={() => { details.current.open = false; setSearch(""); }}>
                <Plus size={14} aria-hidden="true" /> Create workspace
            </Link>
        </div>
    </details>;
}

export function ConfirmAction({ action, onClose, perform }) {
    const dialog = useRef(null);
    const running = useRef(false);
    const [pending, setPending] = useState(false);
    const [error, setError] = useState("");
    const [verification, setVerification] = useState(null);
    const [selected, setSelected] = useState("");
    const method = factorMethod(verification ?? [], selected);
    useEffect(() => {
        if (!dialog.current.open) dialog.current.showModal();
    }, []);

    async function submit(event) {
        event.preventDefault();
        if (running.current) return;
        running.current = true;
        const form = event.currentTarget;
        const values = new FormData(form);
        const password = form.elements.password ? values.get("password") : undefined;
        const factor = factorFrom(values, verification ?? [], selected);
        setPending(true);
        setError("");
        try {
            const result = await perform(action.path, {
                method: action.method ?? "POST", data: action.data, ...(action.scope ? { scope: action.scope } : {})
            }, password, factor);
            action.onDone?.(result);
            dialog.current?.close();
        } catch (failure) {
            if (failure.code === "REAUTH_REQUIRED") setVerification(failure.methods ?? []);
            setError(failure.message);
            if (form.elements.password) form.elements.password.value = "";
            if (form.elements["factor-code"]) form.elements["factor-code"].value = "";
        } finally {
            running.current = false;
            setPending(false);
        }
    }

    return <dialog className="legal-dialog console-dialog" ref={dialog} aria-labelledby="developer-confirm-title"
        onClose={onClose} onCancel={event => { if (running.current) event.preventDefault(); }}>
        <h2 id="developer-confirm-title">{action.title}</h2>
        <p>{action.description}</p>
        <form className="form-stack" onSubmit={submit}>
            {verification && method !== "passkey" && (!verification.length || method) && <Field label="Current password" id="developer-password">
                {attributes => <input {...attributes} type="password" name="password" autoComplete="current-password" autoFocus required />}
            </Field>}
            {verification && <FactorFields methods={verification} selected={selected} onSelect={setSelected} disabled={pending} />}
            <ErrorMessage message={error} />
            <div className="console-actions">
                <button type="button" className="secondary-button" disabled={pending} onClick={() => dialog.current.close()}>Cancel</button>
                <button type="submit" className={action.danger ? "secondary-button danger-button" : "secondary-button"}
                    disabled={pending || (Boolean(verification?.length) && !method)}>
                    {pending ? "Working…" : action.label}
                </button>
            </div>
        </form>
    </dialog>;
}

export function DeveloperTerms({ terms, accepted, setAccepted }) {
    if (!terms) return null;
    return <label className="console-terms">
        <input type="checkbox" checked={accepted} onChange={event => setAccepted(event.target.checked)} />
        <span>I accept the <a href={terms.url} target="_blank" rel="noopener noreferrer">developer terms <ArrowUpRight size={13} /></a> ({terms.version}).</span>
    </label>;
}

export function MoreResults({ state }) {
    const [error, setError] = useState("");
    return <>
        {state.more && <button type="button" className="secondary-button console-more" disabled={state.busy}
            onClick={() => { setError(""); state.next().catch(failure => setError(failure.message)); }}>
            {state.busy ? "Loading…" : "Load more"}
        </button>}
        <ErrorMessage message={error} />
    </>;
}
