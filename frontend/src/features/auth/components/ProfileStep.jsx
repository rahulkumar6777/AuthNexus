import { useState } from "react";
import { BadgeCheck, ChevronDown } from "lucide-react";
import { useWatch } from "react-hook-form";
import { Field, PasswordField, PrimaryButton, ErrorMessage } from "../../../components/FormControls.jsx";
import { countryOptions } from "../validators/signup.js";

export default function ProfileStep({ form, email, legal, reloadLegal, showLegal, changeEmail, onSubmit, pending, error, retryLabel }) {
    const [optional, setOptional] = useState(false);
    const { formState: { errors }, register, control, setFocus } = form;
    const password = useWatch({ control, name: "password" });
    const length = [...password].length;
    const optionalFields = [
        ["phoneNumber", "Phone number", "tel"],
        ["country", "Country", "country-name"],
        ["birthDate", "Date of birth", "bday"],
        ["preferences.locale", "Language tag", "language"],
        ["preferences.timezone", "Time zone", "off"]
    ];
    const firstOptionalError = optionalFields.find(([name]) => name.startsWith("preferences.")
        ? errors.preferences?.[name.split(".")[1]]
        : errors[name]);
    const showOptional = optional || Boolean(firstOptionalError);

    return (
        <>
            <header className="step-header">
                <h1 tabIndex={-1}>Set up your account</h1>
                <p>Add your name and choose a password for your Identra account.</p>
            </header>
            <div className="verified-email">
                <BadgeCheck size={19} aria-hidden="true" /><span>{email}<small>Verified email</small></span>
                <button type="button" className="inline-link" onClick={changeEmail} disabled={pending}>Change</button>
            </div>

            <form className="form-stack profile-form" onSubmit={form.handleSubmit(onSubmit, invalid => {
                const first = Object.keys(invalid)[0];
                if (first === "preferences" || optionalFields.some(([name]) => name === first)) {
                    setOptional(true);
                    requestAnimationFrame(() => setFocus(first === "preferences" ? firstOptionalError?.[0] || "preferences.locale" : first));
                }
            })} noValidate>
                <input type="email" autoComplete="username" name="email" value={email} readOnly className="sr-only" tabIndex={-1} aria-hidden="true" />
                <Field label="Full name" id="name" error={errors.name?.message}>
                    {attributes => <input {...attributes} {...register("name")} autoComplete="name" placeholder="Your full name" required />}
                </Field>
                <PasswordField label="Password" name="password" field={register("password")} error={errors.password?.message}
                    hint={length ? `${length} characters entered · 15–128 required` : "Use 15–128 characters."} />
                <PasswordField label="Confirm password" name="confirmation" field={register("confirmation")} error={errors.confirmation?.message} />
                <button type="button" className="disclosure" aria-expanded={showOptional} aria-controls="optional-profile" onClick={() => setOptional(!showOptional)}>
                    <span>Optional profile details</span><ChevronDown size={16} aria-hidden="true" />
                </button>
                <div className="optional-fields" id="optional-profile" hidden={!showOptional}>
                    {optionalFields.map(([name, label, autocomplete]) => {
                        const fieldError = name.startsWith("preferences.") ? errors.preferences?.[name.split(".")[1]] : errors[name];
                        return (
                            <Field label={label} id={name} key={name} error={fieldError?.message} hint={name === "country" ? "Type a country name or two-letter code." : undefined}>
                                {attributes => <input {...attributes} {...register(name)} autoComplete={autocomplete}
                                    type={name === "birthDate" ? "date" : name === "phoneNumber" ? "tel" : "text"}
                                    list={name === "country" ? "country-options" : undefined}
                                    min={name === "birthDate" ? "1900-01-01" : undefined}
                                    max={name === "birthDate" ? new Date().toISOString().slice(0, 10) : undefined} />}
                            </Field>
                        );
                    })}
                    <datalist id="country-options">{countryOptions.map(({ code, label }) => <option value={label} key={code}>{code}</option>)}</datalist>
                    <Field label="Account theme" id="profile-theme" error={errors.preferences?.theme?.message}>
                        {attributes => <select {...attributes} {...register("preferences.theme")}><option value="system">System</option><option value="light">Light</option><option value="dark">Dark</option></select>}
                    </Field>
                </div>

                <div className="consents">
                    <button type="button" className="inline-link" onClick={showLegal}>View Terms of service and Privacy notice</button>
                    <label><input type="checkbox" {...register("termsAccepted")} aria-invalid={Boolean(errors.termsAccepted)} aria-describedby={errors.termsAccepted ? "terms-error" : undefined} required /> I accept the Terms of service.</label>
                    {errors.termsAccepted && <p id="terms-error" className="field-error">{errors.termsAccepted.message}</p>}
                    <label><input type="checkbox" {...register("privacyNoticeAcknowledged")} aria-invalid={Boolean(errors.privacyNoticeAcknowledged)} aria-describedby={errors.privacyNoticeAcknowledged ? "privacy-error" : undefined} required /> I acknowledge the Privacy notice.</label>
                    {errors.privacyNoticeAcknowledged && <p id="privacy-error" className="field-error">{errors.privacyNoticeAcknowledged.message}</p>}
                    {legal.error && <div><ErrorMessage message={legal.error} /><button type="button" className="inline-link" onClick={reloadLegal}>Reload policy versions</button></div>}
                    {!legal.data && !legal.error && <p role="status">Loading policy versions…</p>}
                </div>

                <ErrorMessage message={error} />
                <PrimaryButton pending={pending} disabled={!legal.data || Boolean(retryLabel)}>{pending ? "Creating account…" : retryLabel || "Create account"}</PrimaryButton>
            </form>
        </>
    );
}
