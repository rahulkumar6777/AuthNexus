import { BadgeCheck } from "lucide-react";
import { useWatch } from "react-hook-form";
import { Field, PasswordField, PrimaryButton, ErrorMessage } from "../../../components/FormControls.jsx";
import ProfileSelect from "../../../components/ProfileSelect.jsx";
import { countryOptions } from "../validators/signup.js";

const languageNames = new Intl.DisplayNames(["en"], { type: "language" });
const languageOptions = [
    "ar", "bn", "de", "en", "en-GB", "en-US", "es", "fa", "fr", "gu", "hi", "id", "it", "ja",
    "kn", "ko", "ml", "mr", "ne", "nl", "pa", "pl", "pt", "pt-BR", "ru", "ta", "te", "th",
    "tr", "uk", "ur", "vi", "zh-Hans", "zh-Hant"
].map(value => ({ value, label: languageNames.of(value) }))
    .sort((first, second) => first.label.localeCompare(second.label));
const timeZones = [...new Set([
    "UTC",
    "Asia/Kolkata",
    Intl.DateTimeFormat().resolvedOptions().timeZone,
    ...(Intl.supportedValuesOf?.("timeZone") ?? [])
])].map(value => ({ value, label: value.replaceAll("_", " ") }));
const countries = countryOptions.map(({ code, label }) => ({ value: code, label }));
const themes = ["System", "Light", "Dark"].map(label => ({ label, value: label.toLowerCase() }));

export default function ProfileStep({ form, email, legal, reloadLegal, showLegal, changeEmail, onSubmit, pending, error, retryLabel }) {
    const { formState: { errors }, register, control } = form;
    const password = useWatch({ control, name: "password" });
    const length = [...password].length;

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

            <form className="form-stack profile-form" onSubmit={form.handleSubmit(onSubmit)} noValidate>
                <input type="email" autoComplete="username" name="email" value={email} readOnly className="sr-only" tabIndex={-1} aria-hidden="true" />
                <Field label="Full name" id="name" error={errors.name?.message}>
                    {attributes => <input {...attributes} {...register("name")} autoComplete="name" placeholder="Your full name" required />}
                </Field>
                <PasswordField label="Password" name="password" field={register("password")} error={errors.password?.message}
                    hint={length ? `${length} characters entered · 15–128 required` : "Use 15–128 characters."} />
                <PasswordField label="Confirm password" name="confirmation" field={register("confirmation")} error={errors.confirmation?.message} />
                <fieldset className="profile-details">
                    <legend>Profile details <span>Optional</span></legend>
                    <div className="optional-fields">
                        <Field label="Phone number" id="phoneNumber" error={errors.phoneNumber?.message}>
                            {attributes => <input {...attributes} {...register("phoneNumber")} type="tel" autoComplete="tel"
                                placeholder="+91 98765 43210" />}
                        </Field>
                        <ProfileSelect label="Country" id="country" name="country" control={control}
                            options={countries} placeholder="Select country" />
                        <Field label="Date of birth" id="birthDate" error={errors.birthDate?.message}>
                            {attributes => <input {...attributes} {...register("birthDate")} type="date" autoComplete="bday"
                                min="1900-01-01" max={new Date().toISOString().slice(0, 10)} />}
                        </Field>
                        <ProfileSelect label="Language" id="profile-language" name="preferences.locale" control={control}
                            options={languageOptions} placeholder="Select language" />
                        <ProfileSelect label="Time zone" id="profile-timezone" name="preferences.timezone" control={control}
                            options={timeZones} placeholder="Select time zone" />
                        <ProfileSelect label="Account theme" id="profile-theme" name="preferences.theme" control={control}
                            options={themes} searchable={false} allowEmpty={false} />
                    </div>
                </fieldset>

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
