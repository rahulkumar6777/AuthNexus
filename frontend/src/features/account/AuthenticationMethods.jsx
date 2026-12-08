import { useEffect, useId, useState } from "react";
import { Link } from "react-router";
import { ErrorMessage, Field, PrimaryButton } from "../../components/FormControls.jsx";
import { ConfirmAction } from "../developer/ConsoleUi.jsx";
import { performPasskey, supportsPasskeys } from "../auth/services/passkeys.js";
import { formatDate } from "./account-format.js";
import { SectionTitle, SettingsBack } from "./AccountUi.jsx";
import { useAccountAction } from "./useAccountAction.js";

const base = "/security/mfa";
const headings = {
    policy: ["Two-step verification", "Manage the extra verification required when you sign in with a password."],
    passkeys: ["Passkeys and security keys", "Use a passkey on a compatible device or a security key that can verify you with a PIN or biometrics."],
    authenticator: ["Authenticator app", "Use an app like Google Authenticator or Microsoft Authenticator to generate sign-in codes."],
    recovery: ["Recovery codes", "Use a saved code once after entering your password if your usual verification method is unavailable."]
};

function SetupFactor({ setup, perform, cancel }) {
    const action = useAccountAction();
    const [image, setImage] = useState("");
    const [expired, setExpired] = useState(false);
    const totp = setup.type === "totp";

    useEffect(() => {
        const expiry = window.setTimeout(() => setExpired(true), setup.expiresIn * 1000);
        return () => window.clearTimeout(expiry);
    }, [setup.expiresIn]);

    useEffect(() => {
        if (!setup.qr || expired) return;
        const bitmap = Uint8Array.from(atob(setup.qr), char => char.charCodeAt(0));
        const url = URL.createObjectURL(new Blob([bitmap], { type: "image/png" }));
        const timer = window.setTimeout(() => setImage(url), 0);
        return () => { window.clearTimeout(timer); URL.revokeObjectURL(url); };
    }, [setup.qr, expired]);

    if (expired) return <div className="security-setup">
        <p role="status">Setup expired. Start again for a new request.</p>
        <button type="button" className="text-link" onClick={cancel}>Close expired setup</button>
    </div>;

    return <form className="form-stack security-setup security-form" onSubmit={event => {
        event.preventDefault();
        const values = new FormData(event.currentTarget);
        void action.run(async () => {
            const proof = totp ? { code: values.get("code") } : {
                name: values.get("name"), response: await performPasskey(setup.options, true)
            };
            await perform(`${base}/${totp ? "totp" : "passkeys"}`, { method: "POST",
                data: { challengeId: setup.challengeId, ...proof },
                signInNotice: totp ? "Your authenticator is ready. Sign in again to continue." : "Your passkey is ready. Sign in again to continue." });
        });
    }}>
        <h2>{totp ? "Connect your authenticator app" : "Choose a name for this passkey"}</h2>
        {totp ? <>
            <p>Scan the QR code, or open the manual key. Then enter the current code from your app.</p>
            {image && <img className="mfa-qr" src={image} width="224" height="224" alt="Identra authenticator setup QR code" />}
            <details><summary>Show manual setup key</summary><code className="mfa-secret">{setup.secret}</code></details>
            <Field label="Authenticator code" id="new-authenticator-code">{attributes => <input {...attributes}
                name="code" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} autoComplete="one-time-code" required />}</Field>
        </> : <Field label="Passkey name" id="new-passkey-name">{attributes => <input {...attributes} name="name"
            placeholder="For example, Work laptop" maxLength={50} required />}</Field>}
        <p className="settings-muted">This setup request expires in five minutes.</p>
        <ErrorMessage message={action.error} />
        <div className="settings-actions">
            <PrimaryButton pending={action.pending}>{totp ? "Verify authenticator" : "Create passkey"}</PrimaryButton>
            <button type="button" className="text-link" onClick={cancel} disabled={action.pending}>Cancel setup</button>
        </div>
    </form>;
}

function PasskeyRow({ item, canRemove, perform, onRemove, renamed }) {
    const [editing, setEditing] = useState(false);
    const action = useAccountAction();
    const id = useId();
    const type = { singleDevice: "Single-device credential", multiDevice: "Multi-device credential" }[item.deviceType];
    return <li>
        <span><strong>{item.name}</strong>
            {type && <small>{type}</small>}
            <small>Added {formatDate(item.createdAt)}</small>
            <small>{item.lastUsedAt ? `Last used ${formatDate(item.lastUsedAt)}` : "Never used to sign in"}</small>
        </span>
        {editing ? <form className="form-stack security-form" onSubmit={event => {
            event.preventDefault();
            const values = new FormData(event.currentTarget);
            void action.run(async () => {
                await perform(`${base}/passkeys/${item.id}`, { method: "PATCH", data: { name: values.get("name") } });
                setEditing(false);
                renamed();
            });
        }}>
            <Field label="Passkey name" id={id}>{attributes => <input {...attributes} name="name" defaultValue={item.name} maxLength={50} required autoFocus />}</Field>
            <ErrorMessage message={action.error} />
            <div className="settings-actions"><button type="submit" className="secondary-button" disabled={action.pending}>Save name</button>
                <button type="button" className="text-link" disabled={action.pending} onClick={() => setEditing(false)}>Cancel</button></div>
        </form> : <div className="settings-actions">
            <button type="button" className="text-link" aria-label={`Rename ${item.name}`} onClick={() => setEditing(true)}>Rename</button>
            {canRemove && <button type="button" className="text-link" aria-label={`Remove ${item.name}`} onClick={() => onRemove(item)}>Remove</button>}
        </div>}
    </li>;
}

function Policy({ data }) {
    const passkeys = data.factors.filter(item => item.type === "passkey").length;
    const totp = data.factors.some(item => item.type === "totp");
    return <div className="security-management">
        <p className="notice">{data.policy.required ? "Password sign-in requires an additional verification method." : "Password sign-in currently uses your password alone."}</p>
        <p>A passkey can also sign you in directly when your device verifies you. A recovery code works once after password entry.</p>
        <dl className="settings-rows">
            <div><dt>Passkeys and security keys</dt><dd>{passkeys ? `${passkeys} enrolled` : "None enrolled"}</dd></div>
            <div><dt>Authenticator app</dt><dd>{totp ? "Set up" : "Not set up"}</dd></div>
            <div><dt>Recovery codes</dt><dd>{data.recoveryCodes.generated ? `${data.backupCount} unused` : "Not generated"}</dd></div>
        </dl>
        <div className="settings-shortcuts">
            <Link to="../authenticator">Manage your authenticator</Link>
            <Link to="../passkeys">Manage passkeys and security keys</Link>
            <Link to="../recovery-codes">Manage recovery codes</Link>
        </div>
        <p className="settings-muted">{data.policy.required
            ? "Keep at least one authenticator or passkey enrolled. Add a replacement before removing your last method."
            : "Set up an authenticator or passkey to require a second verification step during password sign-in."}</p>
    </div>;
}

export default function AuthenticationMethods({ section, data, error, reload, perform }) {
    const [confirmation, setConfirmation] = useState(null);
    const [setup, setSetup] = useState(null);
    const [notice, setNotice] = useState("");
    const [title, description] = headings[section];
    const methods = data?.factors ?? [];
    const authenticator = methods.find(item => item.type === "totp");
    const passkeys = methods.filter(item => item.type === "passkey");
    const canRemove = methods.length > 1 && data?.available;

    function begin(type) {
        const totp = type === "totp";
        setConfirmation({ path: `${base}/${totp ? "totp" : "passkeys"}/options`,
            title: totp ? authenticator ? "Replace your authenticator?" : "Set up an authenticator app" : "Add a passkey",
            description: authenticator && totp ? "Your existing authenticator works until you verify the new one. Completing setup signs out all devices."
                : "Completing setup signs out all devices. Save any recovery codes shown before signing back in.",
            label: "Continue setup", onDone: result => setSetup({ ...result, type }) });
    }

    async function cancel() {
        const { challengeId } = setup;
        setSetup(null);
        try {
            await perform(`${base}/setup/cancel`, { method: "POST", data: { challengeId } });
        } catch {
            setNotice("Setup is closed. Its request will expire automatically.");
        }
    }

    function remove(item) {
        setConfirmation({
            path: `${base}/factors/${item.id}`, method: "DELETE", title: `Remove ${item.name}?`,
            description: "This method will stop working. All devices will be signed out.", label: "Remove method", danger: true,
            signInNotice: "Authentication method removed. Sign in again to continue."
        });
    }

    return <>
        <SettingsBack /><SectionTitle title={title} description={description} />
        {!data && !error && <p role="status" className="settings-muted">Loading security methods…</p>}
        <ErrorMessage message={error} />
        {error && <button type="button" className="text-link" onClick={reload}>Retry</button>}
        {notice && <p role="status" className="notice">{notice}</p>}
        {data && <div className="security-management">
            {!data.available && <p className="notice">Changes to sign-in methods are temporarily unavailable.</p>}
            {section === "policy" && <Policy data={data} />}
            {section === "passkeys" && <>
                {passkeys.length ? <ul className="settings-activity security-method-list">{passkeys.map(item => <PasskeyRow
                    key={item.id} item={item} canRemove={canRemove} perform={perform} onRemove={remove}
                    renamed={() => { setNotice("Passkey name updated."); reload(); }} />)}</ul> : <p className="settings-muted">You haven’t added a passkey yet.</p>}
                {methods.length === 1 && passkeys.length === 1 && <p className="settings-muted">Add another method before removing your only passkey.</p>}
                {!supportsPasskeys() && <p className="notice">To add a passkey, open Identra in a compatible browser on a secure connection.</p>}
                {supportsPasskeys() && data.available && !setup && <div className="settings-actions">
                    <button type="button" className="secondary-button" onClick={() => begin("passkey")}>Add passkey</button>
                </div>}
            </>}
            {section === "authenticator" && <>
                {authenticator ? <dl className="settings-rows">
                    <div><dt>Status</dt><dd>Set up</dd></div>
                    <div><dt>Configured</dt><dd>{formatDate(authenticator.createdAt)}</dd></div>
                    <div><dt>Last used</dt><dd>{authenticator.lastUsedAt ? formatDate(authenticator.lastUsedAt) : "Never used to sign in"}</dd></div>
                </dl> : <p className="settings-muted">You haven’t set up an authenticator app yet.</p>}
                {authenticator && !canRemove && data.available && <p className="settings-muted">Add a passkey before removing your only authenticator, or replace it here.</p>}
                {data.available && !setup && <div className="settings-actions">
                    <button type="button" className="secondary-button" onClick={() => begin("totp")}>{authenticator ? "Replace authenticator" : "Set up authenticator"}</button>
                    {authenticator && canRemove && <button type="button" className="text-link" onClick={() => remove(authenticator)}>Remove authenticator</button>}
                </div>}
            </>}
            {section === "recovery" && <>
                <dl className="settings-rows">
                    <div><dt>Status</dt><dd>{data.recoveryCodes.generated ? "Generated" : "Not generated"}</dd></div>
                    {data.recoveryCodes.generated && <>
                        <div><dt>Unused codes</dt><dd>{data.backupCount}</dd></div>
                        <div><dt>Last generated</dt><dd>{data.recoveryCodes.generatedAt ? formatDate(data.recoveryCodes.generatedAt) : "Unavailable for this set"}</dd></div>
                    </>}
                </dl>
                <p className="settings-muted">Store a copy somewhere safe and private. Identra shows codes only when they are issued.</p>
                {data.policy.required && data.available ? <div className="settings-actions">
                    <button type="button" className="secondary-button" onClick={() => setConfirmation({
                        path: `${base}/recovery-codes`, title: data.recoveryCodes.generated ? "Replace your recovery codes?" : "Generate recovery codes?",
                        description: "Any previous codes will stop working. All devices will be signed out.", label: "Generate new codes"
                    })}>{data.recoveryCodes.generated ? "Generate new recovery codes" : "Generate recovery codes"}</button>
                </div> : !data.policy.required && <Link className="text-link" to="../two-step-verification">Set up two-step verification first</Link>}
            </>}
            {setup && <SetupFactor key={setup.challengeId} setup={setup} perform={perform} cancel={cancel} />}
        </div>}
        {confirmation && <ConfirmAction action={confirmation} onClose={() => setConfirmation(null)}
            perform={(path, options, password, factor) => perform(path, { ...options, password, factor, signInNotice: confirmation.signInNotice })} />}
    </>;
}
