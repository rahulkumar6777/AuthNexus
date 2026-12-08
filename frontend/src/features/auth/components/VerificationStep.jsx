import { useRef, useState } from "react";
import { ArrowLeft } from "lucide-react";
import { ErrorMessage, PrimaryButton } from "../../../components/FormControls.jsx";

export default function VerificationStep({
    email, expired, resendIn, pending, error, retryLabel, verify, resend, changeEmail,
    title = "Check your inbox", description, backLabel = "Change email", codeHint = "Codes are valid for five minutes."
}) {
    const [otp, setOtp] = useState("");
    const [position, setPosition] = useState(-1);
    const [localError, setLocalError] = useState("");
    const input = useRef(null);

    function update(value) {
        const next = value.replace(/[^0-9]/g, "").slice(0, 6);
        setOtp(next);
        setPosition(Math.min(next.length, 5));
        setLocalError("");
    }

    function onSubmit(event) {
        event.preventDefault();
        if (expired || pending || retryLabel) return;
        if (otp.length !== 6) {
            setLocalError("Enter the six-digit code.");
            input.current.focus();
            return;
        }
        void verify(otp);
    }

    return (
        <>
            <header className="step-header">
                <h1>{title}</h1>
                <p>{description ?? <>Enter the code sent to <strong className="email-text">{email}</strong>.</>}</p>
            </header>

            <form className="form-stack" onSubmit={onSubmit} noValidate>
                <div className="field">
                    <label htmlFor="email-code">Verification code</label>
                    <div className="otp-control">
                        <div className="otp-slots" aria-hidden="true">
                            {Array.from({ length: 6 }, (_, index) => (
                                <span key={index} data-active={index === position}>{otp[index] || "·"}</span>
                            ))}
                        </div>
                        <input ref={input} id="email-code" type="text" inputMode="numeric" autoComplete="one-time-code"
                            autoFocus value={otp} readOnly={Boolean(pending)} required aria-describedby={localError || error ? "otp-error otp-hint" : "otp-hint"}
                            aria-invalid={Boolean(localError || error)}
                            onChange={event => update(event.currentTarget.value)}
                            onSelect={event => setPosition(Math.min(event.currentTarget.selectionStart, 5))}
                            onFocus={event => setPosition(Math.min(event.currentTarget.selectionStart, 5))}
                            onBlur={() => setPosition(-1)}
                            onPaste={event => {
                                const value = event.clipboardData.getData("text").replace(/[\s-]/g, "");
                                if (/^\d{6}$/.test(value)) {
                                    event.preventDefault();
                                    update(value);
                                }
                            }}
                        />
                    </div>
                    <p className="field-hint" id="otp-hint">{expired ? "Your code has expired. Request a new one below." : codeHint}</p>
                </div>
                <ErrorMessage id="otp-error" message={localError || error} />
                <PrimaryButton pending={pending === "verify"} disabled={expired || Boolean(pending) || Boolean(retryLabel)}>
                    {pending === "verify" ? "Verifying…" : retryLabel || "Verify email"}
                </PrimaryButton>
            </form>
            <div className="verify-actions">
                <button type="button" className="text-link" onClick={changeEmail} disabled={Boolean(pending)}><ArrowLeft size={15} /> {backLabel}</button>
                {resend && <button type="button" className="text-link" disabled={Boolean(pending || resendIn || retryLabel)} onClick={async () => {
                    if (await resend()) {
                        update("");
                        requestAnimationFrame(() => {
                            input.current?.focus();
                            input.current?.setSelectionRange(0, 0);
                            setPosition(0);
                        });
                    }
                }}>{pending === "send" ? "Requesting…" : resendIn ? `Resend in ${resendIn}s` : "Resend code"}</button>}
            </div>
        </>
    );
}
