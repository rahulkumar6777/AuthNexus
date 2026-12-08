import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { useForm } from "react-hook-form";
import { ErrorMessage, Field, PasswordField, PrimaryButton } from "../../components/FormControls.jsx";
import VerificationStep from "../auth/components/VerificationStep.jsx";
import { SectionTitle, SettingsBack } from "./AccountUi.jsx";
import { NewPasswordFields } from "./PasswordRecovery.jsx";
import { sessionApi } from "../auth/services/sessionApi.js";
import { useAccountAction } from "./useAccountAction.js";
import FactorFields from "../auth/components/FactorFields.jsx";
import { factorFrom, factorMethod, useFactorMethods } from "../auth/services/factorFields.js";

function ConfirmPassword({ field, error, id = "confirm-current-password" }) {
    return <PasswordField label="Current password" name={id} field={field} error={error} autoComplete="current-password" />;
}

function PasswordChange({ perform }) {
    const action = useAccountAction();
    const [methods, setMethods] = useState([]);
    const [selected, setSelected] = useState("");
    const method = factorMethod(methods, selected);
    const form = useForm({ defaultValues: { currentPassword: "", password: "", confirmation: "" } });

    return <form className="form-stack" onSubmit={event => {
        const proof = factorFrom(new FormData(event.currentTarget), methods, selected);
        return form.handleSubmit(({ currentPassword, password }) => action.run(async () => {
            try {
                await perform("/password/change", { method: "POST", scope: "auth", data: { currentPassword, password }, endsSession: true,
                    password: proof?.method === "totp" ? currentPassword : undefined, factor: proof });
            } catch (error) {
                if (error.code === "REAUTH_REQUIRED") setMethods(error.methods ?? []);
                throw error;
            }
            form.reset();
        }))(event);
    }}>
        <p className="settings-muted">Save a new password to sign out every device, including this one.</p>
        <ConfirmPassword field={form.register("currentPassword")} />
        <NewPasswordFields form={form} />
        <FactorFields methods={methods} selected={selected} onSelect={setSelected} disabled={action.pending} />
        <ErrorMessage message={action.error} />
        <PrimaryButton pending={action.pending} disabled={methods.length > 0 && !method}>Change password and sign out</PrimaryButton>
    </form>;
}

function VerifiedChange({ profile, perform, kind }) {
    const [stage, setStage] = useState("start");
    const [target, setTarget] = useState("");
    const [proof, setProof] = useState("");
    const [confirmation, setConfirmation] = useState("");
    const [selected, setSelected] = useState("");
    const { methods, error: factorError, retry: retryFactors } = useFactorMethods(profile.mfaEnabled);
    const method = factorMethod(methods, selected);
    const action = useAccountAction();
    const deletion = kind === "delete";
    const path = deletion ? "/delete" : "/email/change";

    function restart() {
        setStage("start");
        setProof("");
        setTarget("");
        setConfirmation("");
    }

    const start = event => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        const password = form.get("password") ?? undefined;
        const factor = factorFrom(form, methods, selected);
        const address = deletion ? "" : form.get("email").trim().toLowerCase();
        void action.run(async () => {
            await perform(`${path}/request`, { method: "POST", data: deletion ? {} : { email: address }, password, factor });
            setTarget(address);
            setStage("current");
        });
        event.currentTarget.reset();
    };

    const verify = otp => action.run(async () => {
        const segment = deletion ? "verify" : stage === "current" ? "verify-current" : "verify-new";
        const data = await perform(`${path}/${segment}`, { method: "POST", data: { otp } });
        if (data?.token) {
            setProof(data.token);
            setStage("confirm");
        } else {
            setStage("new");
        }
    });

    if (stage === "current" || stage === "new") {
        return <VerificationStep key={stage} title={stage === "new" ? "Verify your new email" : "Verify your current email"}
            email={stage === "new" ? target : profile.email} expired={false} resendIn={0}
            pending={action.pending ? "verify" : ""} error={action.error} verify={verify}
            changeEmail={restart} backLabel="Start again" codeHint="Use the most recent code sent to this address." />;
    }
    if (stage === "confirm") {
        return <form className="form-stack" onSubmit={event => {
            event.preventDefault();
            void action.run(async () => {
                await perform(`${path}/confirm`, {
                    method: "POST", data: deletion ? { token: proof, confirmation } : { token: proof }, endsSession: true
                });
                restart();
            });
        }}>
            <p>{deletion
                ? "This permanently removes your live account, profile, picture and sessions. You will be signed out on every device."
                : `Change your sign-in email to ${target}? You will be signed out on every device.`}</p>
            {deletion && <Field label="Type DELETE to confirm" id="deletion-confirmation">
                {attributes => <input {...attributes} value={confirmation} onChange={event => setConfirmation(event.target.value)} required />}
            </Field>}
            <ErrorMessage message={action.error} />
            <button type="submit" className={deletion ? "secondary-button danger-button" : "primary-button"}
                disabled={action.pending || (deletion && confirmation !== "DELETE")}>{deletion ? "Permanently delete account" : "Confirm email change"}</button>
            <button type="button" className="text-link" onClick={restart} disabled={action.pending}>Cancel or start again</button>
        </form>;
    }

    return <form className="form-stack" onSubmit={start}>
        <p className="settings-muted">{deletion
            ? "Confirm your password and verify your email before deleting your account. There is no grace period."
            : "You’ll verify both your current and new inboxes. Keep access to your current email until the change is complete."}</p>
        {!deletion && <Field label="New email address" id="account-new-email">
            {attributes => <input {...attributes} name="email" type="email" autoComplete="email" required />}
        </Field>}
        {method !== "passkey" && <Field label="Current password" id={`${kind}-password`}>
            {attributes => <input {...attributes} name="password" type="password" autoComplete="current-password" required />}
        </Field>}
        <FactorFields methods={methods} selected={selected} onSelect={setSelected} disabled={action.pending} />
        <ErrorMessage message={factorError} />
        {factorError && <button type="button" className="text-link" onClick={retryFactors}>Reload authentication methods</button>}
        <ErrorMessage message={action.error} />
        <PrimaryButton pending={action.pending} disabled={profile.mfaEnabled && !method}>Send verification code</PrimaryButton>
    </form>;
}

export function PasswordSettings({ perform }) {
    return <>
        <SettingsBack /><SectionTitle title="Change password" />
        <div className="security-form"><PasswordChange perform={perform} /></div>
    </>;
}

export function RecoveryEmailSettings({ profile, perform }) {
    return <>
        <SettingsBack /><SectionTitle title="Sign-in and recovery email" description="Your verified sign-in email also receives password reset codes and security notices." />
        <dl className="settings-rows"><div><dt>Current email</dt><dd>{profile.email}<small>{profile.emailVerified ? "Verified" : "Unverified"}</small></dd></div></dl>
        <section className="settings-section security-form" aria-label="Change email">
            <VerifiedChange profile={profile} perform={perform} kind="email" />
        </section>
    </>;
}

export function Privacy({ profile, showLegal, perform }) {
    const [selected, setSelected] = useState("");
    const { methods, error: factorError, retry: retryFactors } = useFactorMethods(profile.mfaEnabled);
    const method = factorMethod(methods, selected);
    const [expanded, setExpanded] = useState(false);
    const action = useAccountAction();
    const link = useRef(null);
    const [policy, setPolicy] = useState(null);
    const [policyError, setPolicyError] = useState("");

    useEffect(() => {
        const abort = new AbortController();
        sessionApi.account("/privacy", { signal: abort.signal }).then(
            result => { if (!abort.signal.aborted) setPolicy(result); },
            error => { if (!abort.signal.aborted) setPolicyError(error.message); }
        );
        return () => abort.abort();
    }, []);

    return <>
        <SectionTitle title="Privacy and data" description="Review your information and download a copy for your records." />
        <dl className="settings-rows">
            <div><dt>Account owner</dt><dd>{profile.name}</dd></div><div><dt>Verified email</dt><dd>{profile.email}</dd></div>
            {policy && <>
                <div><dt>Terms version</dt><dd>{policy.termsVersion}{policy.accepted?.termsVersion && <small>Accepted version {policy.accepted.termsVersion}</small>}</dd></div>
                <div><dt>Privacy notice version</dt><dd>{policy.privacyNoticeVersion}{policy.accepted?.privacyNoticeVersion && <small>Acknowledged version {policy.accepted.privacyNoticeVersion}</small>}</dd></div>
            </>}
        </dl>
        <ErrorMessage message={policyError} />
        <div className="settings-shortcuts">
            <button type="button" className="text-link" onClick={showLegal}>Terms of service and Privacy notice</button>
            <Link to="/account/management">Account deletion</Link>
        </div>
        <section className="settings-section">
            <div className="settings-section-heading"><h2>Download your data</h2>
                <button type="button" className="text-link" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>{expanded ? "Cancel" : "Export JSON"}</button></div>
            <p className="settings-muted">Includes your profile, preferences, legal acceptance records and a summary of active sessions.</p>
            {expanded && <form className="form-stack" onSubmit={event => {
                event.preventDefault();
                const values = new FormData(event.currentTarget);
                const password = values.get("password") ?? undefined;
                const factor = factorFrom(values, methods, selected);
                event.currentTarget.reset();
                void action.run(async () => {
                    const blob = await perform("/data-export", { method: "POST", data: {}, download: true, password, factor });
                    const url = URL.createObjectURL(blob);
                    link.current.href = url;
                    link.current.click();
                    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
                    setExpanded(false);
                    action.setMessage("Your download is ready.");
                });
            }}>
                {method !== "passkey" && <Field label="Current password" id="export-password">{attributes =>
                    <input {...attributes} type="password" name="password" autoComplete="current-password" required />}
                </Field>}
                <FactorFields methods={methods} selected={selected} onSelect={setSelected} disabled={action.pending} />
                <ErrorMessage message={factorError} />
                {factorError && <button type="button" className="text-link" onClick={retryFactors}>Reload authentication methods</button>}
                <PrimaryButton pending={action.pending} disabled={profile.mfaEnabled && !method}>Download JSON</PrimaryButton>
            </form>}
            <a ref={link} download="identra-account.json" hidden>Download account data</a>
            <ErrorMessage message={action.error} />
            {action.message && <p role="status" className="notice">{action.message}</p>}
        </section>
    </>;
}

export function AccountManagement({ profile, perform }) {
    const [expanded, setExpanded] = useState(false);
    return <>
        <SectionTitle title="Account management" description="Review the consequences before permanently deleting your Identra account." />
        <section className="settings-section">
            <div className="settings-section-heading"><h2>Delete account</h2>
                <button type="button" className="secondary-button danger-button" aria-expanded={expanded}
                    onClick={() => setExpanded(!expanded)}>{expanded ? "Cancel deletion" : "Start deletion"}</button>
            </div>
            {expanded && <VerifiedChange profile={profile} perform={perform} kind="delete" />}
        </section>
    </>;
}
