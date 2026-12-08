import { ArrowRight, Eye, EyeOff, LoaderCircle } from "lucide-react";
import { useState } from "react";

export function Field({ label, id, error, hint, children }) {
    const describedBy = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(" ") || undefined;

    return (
        <div className="field">
            <label htmlFor={id}>{label}</label>
            {children({ id, "aria-invalid": Boolean(error), "aria-describedby": describedBy })}
            {hint && <p className="field-hint" id={`${id}-hint`}>{hint}</p>}
            {error && <p className="field-error" id={`${id}-error`}>{error}</p>}
        </div>
    );
}

export function PasswordField({ label, name, field, error, hint, autoComplete = "new-password" }) {
    const [visible, setVisible] = useState(false);
    return (
        <Field label={label} id={name} error={error} hint={hint}>
            {attributes => (
                <div className="input-wrap">
                    <input {...attributes} {...field} type={visible ? "text" : "password"} autoComplete={autoComplete} required />
                    <button type="button" className="password-toggle" aria-label={`${visible ? "Hide" : "Show"} ${label.toLowerCase()}`} onClick={() => setVisible(!visible)}>
                        {visible ? <EyeOff size={17} /> : <Eye size={17} />}
                    </button>
                </div>
            )}
        </Field>
    );
}

export function PrimaryButton({ children, pending, disabled }) {
    return (
        <button type="submit" className="primary-button" disabled={pending || disabled} aria-busy={pending}>
            {children}
            {pending ? <LoaderCircle className="spinner" size={18} aria-hidden="true" /> : <ArrowRight size={18} aria-hidden="true" />}
        </button>
    );
}

export function ErrorMessage({ message, id }) {
    return message ? <p role="alert" id={id} className="error-message">{message}</p> : null;
}
