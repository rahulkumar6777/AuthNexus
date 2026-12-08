import { Link } from "react-router";
import { useForm } from "react-hook-form";
import { Field, PasswordField, PrimaryButton, ErrorMessage } from "../../../components/FormControls.jsx";

export default function LoginStep({ onSubmit, onPasskey, pending, error, expired, notice, emailHint = "", signupPath = "/signup" }) {
    const { register, handleSubmit, getValues, formState: { errors } } = useForm({
        mode: "onTouched",
        defaultValues: { email: emailHint, password: "", rememberMe: false }
    });

    return (
        <>
            <header className="step-header">
                <h1>Sign in to Identra</h1>
                <p>Use the email address you verified when you created your account.</p>
            </header>
            {expired && <p className="notice" role="status">Your session ended. Sign in again to continue.</p>}
            {notice && <p className="notice" role="status">{notice}</p>}
            <form className="form-stack" onSubmit={handleSubmit(onSubmit)} noValidate>
                <Field label="Email address" id="login-email" error={errors.email?.message}>
                    {attributes => <input {...attributes} {...register("email", {
                        required: "Enter your email address.",
                        validate: value => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim()) || "Enter a valid email address."
                    })} type="email" autoComplete="username" autoCapitalize="none" spellCheck={false} required />}
                </Field>
                <PasswordField label="Password" name="login-password" field={register("password", {
                    required: "Enter your password.",
                    maxLength: { value: 256, message: "That password is too long." }
                })} autoComplete="current-password" error={errors.password?.message} />
                <div className="consents">
                    <label><input type="checkbox" {...register("rememberMe")} /> Keep me signed in on this device</label>
                </div>
                <ErrorMessage message={error} />
                <PrimaryButton pending={pending}>{pending ? "Signing in…" : "Sign in"}</PrimaryButton>
            </form>
            {onPasskey && <button type="button" className="secondary-button" disabled={pending}
                onClick={() => onPasskey(getValues("rememberMe"))}>Sign in with a passkey</button>}
            <p className="legal-note"><Link className="inline-link" to="/forgot-password">Forgot password?</Link></p>
            <p className="legal-note">New to Identra? <Link className="inline-link" to={signupPath}>Create an account</Link></p>
        </>
    );
}
