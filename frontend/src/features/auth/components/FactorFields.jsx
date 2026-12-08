import { useId } from "react";
import { Field } from "../../../components/FormControls.jsx";
import { factorMethod, usableMethods } from "../services/factorFields.js";

const labels = { totp: "Authenticator app", passkey: "Passkey or security key", backup: "Recovery code" };

export default function FactorFields({ methods, selected, onSelect, disabled }) {
    const id = useId();
    const method = factorMethod(methods, selected);
    const available = usableMethods(methods);
    if (!method) return methods.length > 0 && <p role="status" className="notice">Use a browser that supports your registered passkey.</p>;

    return <>
        {available.length > 1 && <Field label="Verification method" id={`${id}-method`}>
            {attributes => <select {...attributes} value={method} onChange={event => onSelect(event.target.value)} disabled={disabled}>
                {available.map(item => <option key={item} value={item}>{labels[item]}</option>)}
            </select>}
        </Field>}
        {method !== "passkey" && <Field label={method === "backup" ? "One-time recovery code" : "Authenticator code"} id={`${id}-code`}>
            {attributes => <input {...attributes} key={method} name="factor-code" autoComplete="one-time-code" required
                inputMode={method === "totp" ? "numeric" : "text"} spellCheck={false} autoCapitalize="none"
                maxLength={method === "totp" ? 6 : 35} pattern={method === "totp" ? "[0-9]{6}" : undefined} disabled={disabled} />}
        </Field>}
        {method === "passkey" && <p className="settings-muted">Your device will ask you to verify with your passkey or security key.</p>}
    </>;
}
