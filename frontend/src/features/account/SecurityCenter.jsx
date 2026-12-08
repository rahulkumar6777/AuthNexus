import { useEffect, useState } from "react";
import { ChevronRight, Fingerprint, KeyRound, Link2, Mail, Monitor, ShieldCheck, Smartphone, Ticket } from "lucide-react";
import { Link, Route, Routes } from "react-router";
import { ErrorMessage } from "../../components/FormControls.jsx";
import { sessionApi } from "../auth/services/sessionApi.js";
import { PasswordSettings, RecoveryEmailSettings } from "./SecuritySettings.jsx";
import AuthenticationMethods from "./AuthenticationMethods.jsx";
import Activity from "./SecurityActivity.jsx";
import { SectionTitle } from "./AccountUi.jsx";
import { formatDate } from "./account-format.js";

const base = "/account/security";

function SecurityRow({ icon: Icon, title, description, status, to }) {
    return <Link className="security-row" to={to}>
        <span className="security-row-icon"><Icon size={19} aria-hidden="true" /></span>
        <span className="security-row-copy"><strong>{title}</strong><small>{description}</small></span>
        {status && <span className="security-row-status">{status}</span>}
        <ChevronRight className="security-row-arrow" size={17} aria-hidden="true" />
    </Link>;
}

function Overview({ profile, sessions, data, error, reload }) {
    const current = sessions?.find(item => item.current);
    const passkeys = data?.factors.filter(item => item.type === "passkey").length;
    const authenticator = data?.factors.some(item => item.type === "totp");
    return <>
        <SectionTitle title="Sign-in and security" description="Choose how you sign in, recover access, and manage where your Identra account is used." />
        <ErrorMessage message={error} />
        {error && <button type="button" className="text-link" onClick={reload}>Reload security settings</button>}
        {!data && !error && <p role="status" className="settings-muted">Loading sign-in methods…</p>}
        <section className="security-group" aria-labelledby="security-sign-in">
            <h2 id="security-sign-in">How you sign in</h2>
            <div className="security-rows">
                <SecurityRow icon={KeyRound} title="Password" description="Change the password you use to sign in." to={`${base}/password`}
                    status={profile.passwordChangedAt ? `Changed ${formatDate(profile.passwordChangedAt)}` : undefined} />
                <SecurityRow icon={ShieldCheck} title="Two-step verification" description="See when Identra asks for another sign-in method."
                    to={`${base}/two-step-verification`} status={data && (data.policy.required ? "Required with password" : "Not enabled")} />
                <SecurityRow icon={Fingerprint} title="Passkeys and security keys" description="Sign in with a compatible device or security key."
                    to={`${base}/passkeys`} status={data && (passkeys ? `${passkeys} enrolled` : "None enrolled")} />
                <SecurityRow icon={Smartphone} title="Authenticator app" description="Use a six-digit code from your authenticator."
                    to={`${base}/authenticator`} status={data && (authenticator ? "Set up" : "Not set up")} />
            </div>
        </section>
        <section className="security-group" aria-labelledby="security-recovery">
            <h2 id="security-recovery">Recovery methods</h2>
            <div className="security-rows">
                <SecurityRow icon={Mail} title="Sign-in and recovery email" description={profile.email} to={`${base}/email`}
                    status={profile.emailVerified ? "Verified" : "Unverified"} />
                <SecurityRow icon={Ticket} title="Recovery codes" description="Use a saved code if you can’t access your usual sign-in method."
                    to={`${base}/recovery-codes`} status={data && (data.recoveryCodes.generated ? `${data.backupCount} unused` : "Not generated")} />
            </div>
        </section>
        <section className="security-group" aria-labelledby="security-devices">
            <h2 id="security-devices">Your devices</h2>
            <div className="security-rows">
                <SecurityRow icon={Monitor} title="Manage devices and sessions" to="/account/devices"
                    description={current ? `This device: ${current.browser} on ${current.operatingSystem}` : "Review or sign out devices."}
                    status={sessions ? `${sessions.length} active` : undefined} />
            </div>
        </section>
        <section className="security-group" aria-labelledby="security-recent">
            <div className="settings-section-heading"><h2 id="security-recent">Recent security activity</h2>
                <Link className="text-link" to="/account/activity">View full history</Link></div>
            <Activity compact />
        </section>
        <section className="security-group" aria-labelledby="security-connections">
            <h2 id="security-connections">Third-party connections</h2>
            <div className="security-rows"><SecurityRow icon={Link2} title="Connected applications" to="/account/connections"
                description="Review shared information and remove an application’s access." /></div>
        </section>
    </>;
}

export default function SecurityCenter({ profile, sessions, perform }) {
    const [state, setState] = useState({});
    const [version, setVersion] = useState(0);
    const reload = () => { setState({}); setVersion(value => value + 1); };
    useEffect(() => {
        const controller = new AbortController();
        void sessionApi.account("/security/mfa", { signal: controller.signal }).then(data => {
            if (!controller.signal.aborted) setState({ data });
        }, error => { if (!controller.signal.aborted) setState({ error: error.message }); });
        return () => controller.abort();
    }, [version]);

    return <Routes>
        <Route index element={<Overview profile={profile} sessions={sessions} {...state} reload={reload} />} />
        <Route path="password" element={<PasswordSettings perform={perform} />} />
        <Route path="email" element={<RecoveryEmailSettings profile={profile} perform={perform} />} />
        {Object.entries({ "two-step-verification": "policy", passkeys: "passkeys", authenticator: "authenticator", "recovery-codes": "recovery" })
            .map(([route, section]) => <Route key={route} path={route} element={<AuthenticationMethods key={section}
                section={section} {...state} reload={reload} perform={perform} />} />)}
        <Route path="*" element={<><SectionTitle title="Security setting unavailable" /><Link className="text-link" to={base}>Back to sign-in and security</Link></>} />
    </Routes>;
}
