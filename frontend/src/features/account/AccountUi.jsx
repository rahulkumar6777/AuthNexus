import { ChevronLeft } from "lucide-react";
import { Link } from "react-router";
import { usePageTitle } from "../../components/usePageTitle.js";
import "./security-center.css";

export function SectionTitle({ title, description }) {
    usePageTitle(title);
    return <header className="settings-title"><h1>{title}</h1>{description && <p>{description}</p>}</header>;
}

export function SettingsBack({ to = "/account/security", children = "Sign-in and security" }) {
    return <Link className="settings-back" to={to}><ChevronLeft size={15} aria-hidden="true" />{children}</Link>;
}

export function Avatar({ user, source }) {
    const initials = (user.name ?? "").trim().split(/\s+/).slice(0, 2).map(part => Array.from(part)[0]).join("").toUpperCase();
    return <span className="settings-avatar" aria-hidden="true">{initials || "I"}
        {source && <img key={source} src={source} alt="" onError={event => { event.currentTarget.hidden = true; }} />}
    </span>;
}
