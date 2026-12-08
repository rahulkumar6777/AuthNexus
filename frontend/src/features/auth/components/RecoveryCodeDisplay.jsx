import { useState } from "react";
import { usePageTitle } from "../../../components/usePageTitle.js";

export default function RecoveryCodeDisplay({ codes, done }) {
    usePageTitle("Save recovery codes");
    const [message, setMessage] = useState("");
    const text = codes.join("\n") + "\n";
    const copy = async () => {
        try { await navigator.clipboard.writeText(text); setMessage("Recovery codes copied."); }
        catch { setMessage("Clipboard is unavailable. You can download the codes instead."); }
    };
    const download = () => {
        const url = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
        const link = document.createElement("a");
        link.href = url;
        link.download = "identra-recovery-codes.txt";
        link.click();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
        setMessage("Recovery codes downloaded. Move the file somewhere safe.");
    };
    return <div className="form-stack recovery-code-display">
        <header className="step-header"><h1>Save your recovery codes</h1>
            <p>Each code works once. Save these somewhere private before you leave this screen.</p></header>
        <ul className="mfa-codes" aria-label="One-time recovery codes">{codes.map(code => <li key={code}><code>{code}</code></li>)}</ul>
        <div className="settings-actions">
            <button type="button" className="secondary-button" onClick={copy}>Copy codes</button>
            <button type="button" className="secondary-button" onClick={download}>Download codes</button>
        </div>
        <p role="status" className="settings-muted">{message}</p>
        <p className="notice">Your security settings changed. Sign in again after saving your codes.</p>
        <button type="button" className="primary-button" onClick={done}>I saved my codes</button>
    </div>;
}
