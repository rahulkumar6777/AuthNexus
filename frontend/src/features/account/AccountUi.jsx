export function SectionTitle({ title, description }) {
    return <header className="settings-title"><h1>{title}</h1>{description && <p>{description}</p>}</header>;
}

export function Avatar({ user, source }) {
    const initials = (user.name ?? "").trim().split(/\s+/).slice(0, 2).map(part => Array.from(part)[0]).join("").toUpperCase();
    return <span className="settings-avatar" aria-hidden="true">{initials || "I"}
        {source && <img key={source} src={source} alt="" onError={event => { event.currentTarget.hidden = true; }} />}
    </span>;
}
