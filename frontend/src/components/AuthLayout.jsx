import { ArrowUpRight, Check, ChevronRight, Moon, Sun } from "lucide-react";
import { useState, useSyncExternalStore } from "react";
import { Link } from "react-router";

const steps = ["Email", "Verification", "Profile"];

function BrandArtwork() {
    return (
        <svg viewBox="0 0 530 445" className="brand-artwork" aria-hidden="true" fill="none">
            <defs>
                <pattern id="brand-grid" width="22" height="22" patternUnits="userSpaceOnUse">
                    <path d="M22 0H0V22" stroke="#d8f2cb" strokeOpacity=".075" />
                </pattern>
                <clipPath id="brand-window"><rect x="0" y="0" width="530" height="445" /></clipPath>
            </defs>
            <g clipPath="url(#brand-window)">
                <path d="M0 0h530v445H0z" fill="url(#brand-grid)" />
                <circle cx="265" cy="225" r="158" stroke="#daf1cd" strokeOpacity=".15" strokeDasharray="2 8" />
                <circle cx="265" cy="225" r="197" stroke="#daf1cd" strokeOpacity=".1" />
                {Array.from({ length: 21 }, (_, index) => (
                    <path key={index}
                        d="M65 258 223 100q21-21 42 0l82 82q21 21 0 42l-85 85q-21 21-42 0l-43-43q-18-18 0-36l105-105q21-21 42 0l124 124"
                        transform={`translate(${(index - 10) * 3.3} ${(index - 10) * 6.9})`}
                        stroke={index === 10 ? "#defc88" : "#a0d395"}
                        strokeOpacity={index === 10 ? ".95" : .17 + index * .018}
                    />
                ))}
                <path d="M79 82h16m-8-8v16m347 238h16m-8-8v16m-49-246h12m-6-6v12" stroke="#c7ea9e" strokeOpacity=".5" />
                <circle cx="102" cy="332" r="3" fill="#dfff78" />
                <circle cx="436" cy="137" r="3" fill="#dfff78" />
            </g>
        </svg>
    );
}

const publicUrl = (value) => {
    try {
        const url = new URL(value);
        if (url.protocol === "https:") return url.href;
    } catch {
        // The version information is still available without a configured document URL.
    }
    return undefined;
};

const darkPreference = "(prefers-color-scheme: dark)";
const subscribeAppearance = listener => {
    const preference = window.matchMedia(darkPreference);
    preference.addEventListener("change", listener);
    return () => preference.removeEventListener("change", listener);
};

export default function AuthLayout({ step, legal, reloadLegal, children, variant = "signup", appearance, brandDescription }) {
    const [mode, setMode] = useState(() => {
        try {
            const saved = localStorage.getItem("identra-theme");
            if (saved === "light" || saved === "dark") return saved;
        } catch {
            // The system preference remains available.
        }
        return null;
    });
    const systemDark = useSyncExternalStore(subscribeAppearance, () => window.matchMedia(darkPreference).matches);
    const systemMode = systemDark ? "dark" : "light";
    const theme = appearance === "system" ? systemMode : appearance ?? mode ?? systemMode;

    function toggleTheme() {
        const next = theme === "dark" ? "light" : "dark";
        setMode(next);
        try {
            localStorage.setItem("identra-theme", next);
        } catch {
            // The preference still applies to this page.
        }
    }

    const termsUrl = publicUrl(import.meta.env.VITE_TERMS_URL);
    const privacyUrl = publicUrl(import.meta.env.VITE_PRIVACY_URL);
    const showLegal = () => document.getElementById("signup-legal").showModal();

    return (
        <div className="auth-shell" data-theme={theme} data-view={variant}>
            <header className="topbar">
                <div className="wordmark"><img src="/favicon.svg" alt="" width="37" height="37" />Identra<span>.</span></div>
                <div className="top-actions">
                    {variant === "signup" && <Link className="text-link" to="/login">Sign in</Link>}
                    <button type="button" className="text-link desktop-legal" onClick={showLegal}>Terms & privacy <ArrowUpRight size={14} /></button>
                    {!appearance && <button type="button" className="icon-button" onClick={toggleTheme}
                        aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}>
                        {theme === "dark" ? <Sun size={17} /> : <Moon size={17} />}
                    </button>}
                </div>
            </header>

            <div className="auth-grid">
                <aside className="brand-panel">
                    <BrandArtwork />
                    <div className="brand-copy">
                        <div className="brand-rule" />
                        <p className="brand-title">Your identity.<br />In your hands.</p>
                        <p className="brand-description">{brandDescription ?? (variant === "signup" ? "Set up your account and choose which profile details to share." : "Sign in to review your account and manage your active sessions.")}</p>
                    </div>
                </aside>

                <main className="main-panel" id="main-content">
                    <div className="form-column">
                        {step !== null && <ol className="steps" aria-label="Registration progress">
                            {steps.map((name, index) => (
                                <li key={name} aria-current={index === step ? "step" : undefined} data-complete={index < step}>
                                    <span className="step-number" aria-hidden="true">{index < step ? <Check size={13} /> : index + 1}</span>
                                    <span>{name}</span>
                                    {index < 2 && <ChevronRight aria-hidden="true" className="step-divider" size={13} />}
                                </li>
                            ))}
                        </ol>}
                        {children(showLegal)}
                    </div>
                </main>
            </div>

            <footer className="footer"><span>Identra</span><button type="button" className="text-link" onClick={showLegal}>Terms & privacy <ArrowUpRight size={13} /></button></footer>

            <dialog id="signup-legal" className="legal-dialog" aria-labelledby="legal-title">
                <h2 id="legal-title">Terms & privacy</h2>
                <p>These are Identra’s current policy versions.</p>
                {legal.data ? (
                    <dl>
                        <div><dt>{termsUrl ? <a href={termsUrl} target="_blank" rel="noopener noreferrer">Terms of service ↗</a> : "Terms of service"}</dt><dd>{legal.data.termsVersion}</dd></div>
                        <div><dt>{privacyUrl ? <a href={privacyUrl} target="_blank" rel="noopener noreferrer">Privacy notice ↗</a> : "Privacy notice"}</dt><dd>{legal.data.privacyNoticeVersion}</dd></div>
                    </dl>
                ) : <p>{legal.error || "Loading policy versions…"}</p>}
                <div className="flex flex-wrap justify-end gap-3">
                    {legal.error && <button type="button" className="secondary-button" onClick={reloadLegal}>Retry</button>}
                    <form method="dialog"><button type="submit" className="secondary-button">Close</button></form>
                </div>
            </dialog>
        </div>
    );
}
