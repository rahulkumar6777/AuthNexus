import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { ErrorMessage, Field, PrimaryButton } from "../../components/FormControls.jsx";
import ProfileSelect from "../../components/ProfileSelect.jsx";
import { countryOptions } from "../auth/validators/signup.js";
import { Avatar, SectionTitle } from "./AccountUi.jsx";
import { useAccountAction, useUnsavedChanges } from "./useAccountAction.js";

const countries = countryOptions.map(({ code, label }) => ({ value: code, label }));
const zoneOptions = [...new Set(["UTC", "Asia/Kolkata", ...(Intl.supportedValuesOf?.("timeZone") ?? [])])]
    .map(value => ({ value, label: value.replaceAll("_", " ") }));
const personalFields = [
    ["name", "Full name", "name"], ["givenName", "Given name", "given-name"],
    ["familyName", "Family name", "family-name"], ["username", "Username", "nickname"],
    ["birthDate", "Date of birth", "bday"], ["phoneNumber", "Phone number", "tel"]
];
const defaults = profile => Object.fromEntries([...personalFields.map(([name]) => name), "country"]
    .map(name => [name, profile[name] ?? ""]));

function FormStatus({ action }) {
    return <><ErrorMessage message={action.error} />{action.message && <p role="status" className="notice">{action.message}</p>}</>;
}

function PictureEditor({ profile, perform, onSaved }) {
    const [file, setFile] = useState(null);
    const [preview, setPreview] = useState(null);
    const action = useAccountAction();

    useEffect(() => {
        if (!file) return;
        const url = URL.createObjectURL(file);
        const timer = window.setTimeout(() => setPreview(url), 0);
        return () => { window.clearTimeout(timer); URL.revokeObjectURL(url); };
    }, [file]);

    return <section className="settings-section">
        <div className="settings-identity"><Avatar user={profile} source={file ? preview : profile.avatar} />
            <div><h2>Profile picture</h2><p>JPEG, PNG or WebP, up to 2 MB.</p></div>
        </div>
        <div className="settings-actions">
            <label className="secondary-button settings-file">Choose picture
                <input type="file" accept="image/png,image/jpeg,image/webp" onChange={event => {
                    setFile(event.target.files[0] ?? null);
                    event.target.value = "";
                }} /></label>
            {file ? <>
                <button type="button" className="secondary-button" disabled={action.pending} onClick={() => action.run(async () => {
                    if (file.size > 2 * 1024 * 1024) throw new Error("Choose an image no larger than 2 MB.");
                    onSaved(await perform("/avatar", { method: "POST", raw: file }));
                    setFile(null);
                    action.setMessage("Profile picture saved.");
                })}>Save picture</button>
                <button type="button" className="text-link" onClick={() => setFile(null)}>Cancel</button>
            </> : profile.avatar && <button type="button" className="secondary-button" disabled={action.pending}
                onClick={() => action.run(async () => {
                    onSaved({ avatar: (await perform("/avatar", { method: "DELETE" }))?.avatar ?? null });
                    action.setMessage("Profile picture removed.");
                })}>Remove picture</button>}
        </div>
        <FormStatus action={action} />
    </section>;
}

export function PersonalInformation({ profile, perform, onSaved }) {
    const [editing, setEditing] = useState(false);
    const { register, control, handleSubmit, reset, formState, setError } = useForm({ defaultValues: defaults(profile) });
    const action = useAccountAction();
    useUnsavedChanges(editing && formState.isDirty);

    const save = handleSubmit(values => action.run(async () => {
        const changes = Object.fromEntries(Object.keys(formState.dirtyFields)
            .map(name => [name, values[name].trim() || null]));
        try {
            const data = await perform("/profile", { method: "PATCH", data: changes });
            onSaved(data);
            reset(defaults(data));
            setEditing(false);
            action.setMessage("Profile details saved.");
        } catch (error) {
            for (const field of error.fields ?? []) setError(field.field, { message: field.message });
            throw error;
        }
    }));

    return <>
        <SectionTitle title="Personal information" description="Choose the details that appear on your Identra account." />
        <PictureEditor profile={profile} perform={perform} onSaved={onSaved} />
        <section className="settings-section">
            <div className="settings-section-heading"><h2>Profile details</h2>
                {!editing && <button className="text-link" type="button" onClick={() => { reset(defaults(profile)); setEditing(true); }}>Edit details</button>}
            </div>
            {editing ? <form className="form-stack" onSubmit={save}>
                <div className="settings-fields">
                    {personalFields.map(([name, label, autocomplete]) => (
                        <Field key={name} id={name} label={label} error={formState.errors[name]?.message}>
                            {attributes => <input {...attributes} {...register(name, { required: name === "name" && "Enter your full name." })}
                                type={name === "birthDate" ? "date" : name === "phoneNumber" ? "tel" : "text"}
                                autoComplete={autocomplete} required={name === "name"} />}
                        </Field>
                    ))}
                    <ProfileSelect id="profile-country" name="country" label="Country" placeholder="Select country" options={countries} control={control} />
                </div>
                <div className="settings-actions">
                    <button className="secondary-button" type="submit" disabled={action.pending || !formState.isDirty}>{action.pending ? "Saving…" : "Save changes"}</button>
                    <button className="text-link" type="button" disabled={action.pending}
                        onClick={() => { reset(defaults(profile)); setEditing(false); }}>Cancel</button>
                </div>
            </form> : <dl className="settings-rows">
                {personalFields.map(([name, label]) => <div key={name}><dt>{label}</dt><dd>
                    {profile[name] || "Not set"}
                    {name === "phoneNumber" && profile.phoneNumber && <small>{profile.phoneVerified ? "Verified" : "Unverified"}</small>}
                </dd></div>)}
                <div><dt>Country</dt><dd>{countries.find(item => item.value === profile.country)?.label ?? "Not set"}</dd></div>
                {profile.age !== null && <div><dt>Age</dt><dd>{profile.age}</dd></div>}
                <div><dt>Email address</dt><dd>{profile.email}<small>Verified</small></dd></div>
            </dl>}
            <FormStatus action={action} />
        </section>
    </>;
}

export function Preferences({ profile, perform, onSaved }) {
    const { register, control, handleSubmit, formState, reset } = useForm({ defaultValues: profile.preferences });
    const action = useAccountAction();
    useUnsavedChanges(formState.isDirty);
    const zones = zoneOptions.some(zone => zone.value === profile.preferences.timezone) ? zoneOptions
        : [...zoneOptions, { value: profile.preferences.timezone, label: profile.preferences.timezone }];

    return <>
        <SectionTitle title="Preferences" description="Set your preferred language, time zone, appearance and optional notices." />
        <form className="form-stack settings-section" onSubmit={handleSubmit(values => action.run(async () => {
            const data = await perform("/preferences", { method: "PATCH", data: values });
            onSaved(data);
            reset(data);
            action.setMessage("Preferences saved.");
        }))}>
            <div className="settings-fields">
                <Field id="account-locale" label="Language tag" hint="For example, en, hi or en-GB.">
                    {attributes => <input {...attributes} {...register("locale")} autoComplete="language" required />}
                </Field>
                <ProfileSelect id="account-timezone" name="timezone" label="Time zone" control={control} options={zones} allowEmpty={false} />
                <ProfileSelect id="account-theme" name="theme" label="Appearance" control={control}
                    options={["System", "Light", "Dark"].map(label => ({ label, value: label.toLowerCase() }))}
                    allowEmpty={false} searchable={false} />
            </div>
            <label className="settings-checkbox"><input type="checkbox" {...register("securityNotifications")} /> Email me about unfamiliar device sign-ins</label>
            <p className="settings-muted">Essential security emails still apply to password, email address and account changes.</p>
            <div className="settings-actions">
                <PrimaryButton pending={action.pending} disabled={!formState.isDirty}>Save preferences</PrimaryButton>
                <button type="button" className="text-link" disabled={!formState.isDirty || action.pending} onClick={() => reset(profile.preferences)}>Cancel</button>
            </div>
            <FormStatus action={action} />
        </form>
    </>;
}
