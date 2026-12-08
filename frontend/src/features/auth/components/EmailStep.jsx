import { Mail, ShieldCheck } from "lucide-react";
import { Field, PrimaryButton, ErrorMessage } from "../../../components/FormControls.jsx";

export default function EmailStep({ form, onSubmit, pending, error, retryLabel, showLegal }) {
    const { formState: { errors }, register } = form;

    return (
        <>
            <header className="step-header">
                <h1 tabIndex={-1}>Create your<br className="desktop-break" /> Identra account</h1>
                <p>Start with your email address. We’ll send you a six-digit code to verify it.</p>
            </header>

            <form className="form-stack" onSubmit={form.handleSubmit(onSubmit)} noValidate>
                <Field label="Email address" id="signup-email" error={errors.email?.message}>
                    {attributes => (
                        <div className="input-wrap has-prefix">
                            <Mail aria-hidden="true" size={18} />
                            <input {...attributes} {...register("email")} type="email" autoComplete="email"
                                autoCapitalize="none" spellCheck={false} placeholder="you@example.com" readOnly={pending} required />
                        </div>
                    )}
                </Field>
                <ErrorMessage message={error} />
                <PrimaryButton pending={pending} disabled={Boolean(retryLabel)}>{pending ? "Requesting code…" : retryLabel || "Continue with email"}</PrimaryButton>
            </form>

            <div className="trust-note">
                <ShieldCheck aria-hidden="true" size={20} />
                <div><strong>Codes expire after five minutes.</strong><p>You can request a new one from the verification screen.</p></div>
            </div>
            <p className="legal-note">You’ll review the <button type="button" className="inline-link" onClick={showLegal}>Terms of service and Privacy notice</button> before creating your account.</p>
        </>
    );
}
