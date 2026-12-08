import { useState } from "react";
import { ErrorMessage, PrimaryButton } from "../../../components/FormControls.jsx";
import FactorFields from "./FactorFields.jsx";
import { factorFrom, factorMethod } from "../services/factorFields.js";

export default function MfaLogin({ methods, error, pending, onVerify, onCancel }) {
    const [selected, setSelected] = useState("");
    return <>
        <header className="step-header"><h1>Verify your sign-in</h1><p>Use an authentication method registered to your account.</p></header>
        <form className="form-stack" onSubmit={event => {
            event.preventDefault();
            const form = event.currentTarget;
            const proof = factorFrom(new FormData(form), methods, selected);
            form.reset();
            if (proof) void onVerify(proof);
        }}>
            <FactorFields methods={methods} selected={selected} onSelect={setSelected} disabled={pending} />
            <ErrorMessage message={error} />
            <PrimaryButton pending={pending} disabled={!factorMethod(methods, selected)}>Verify and sign in</PrimaryButton>
            <button type="button" className="text-link" onClick={onCancel} disabled={pending}>Back to sign in</button>
        </form>
    </>;
}
