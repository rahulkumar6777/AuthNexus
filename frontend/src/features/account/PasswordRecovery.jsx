import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { useForm, useWatch } from "react-hook-form";
import AuthLayout from "../../components/AuthLayout.jsx";
import { usePageTitle } from "../../components/usePageTitle.js";
import { ErrorMessage, Field, PasswordField, PrimaryButton } from "../../components/FormControls.jsx";
import { sessionApi } from "../auth/services/sessionApi.js";
import { signupApi } from "../auth/services/signupApi.js";
import VerificationStep from "../auth/components/VerificationStep.jsx";

export function NewPasswordFields({ form }) {
    const password = useWatch({ control: form.control, name: "password", defaultValue: "" });
    const { errors } = form.formState;

    return <>
        <PasswordField label="New password" name="password" field={form.register("password", {
            validate: value => value.isWellFormed() && [...value].length >= 15 && [...value].length <= 128 || "Use 15–128 valid characters."
        })} error={errors.password?.message} hint="Use 15–128 characters." />
        <PasswordField label="Confirm new password" name="confirmation" field={form.register("confirmation", {
            validate: value => value === password || "The passwords don’t match."
        })} error={errors.confirmation?.message} />
    </>;
}

export default function PasswordRecovery() {
    const [step, setStep] = useState("email");
    usePageTitle(step === "done" ? "Password reset" : "Reset your password");
    const [email, setEmail] = useState("");
    const [challenge, setChallenge] = useState(null);
    const [proof, setProof] = useState(null);
    const [now, setNow] = useState(Date.now);
    const [error, setError] = useState("");
    const [legal, setLegal] = useState({ data: null, error: "" });
    const [pending, setPending] = useState("");
    const [retryAt, setRetryAt] = useState(0);
    const running = useRef(false);
    const form = useForm({ defaultValues: { password: "", confirmation: "" } });

    const loadLegal = () => signupApi.legal().then(data => setLegal({ data, error: "" }),
        failure => setLegal({ data: null, error: failure.message }));

    useEffect(() => {
        void loadLegal();
        const timer = window.setInterval(() => setNow(Date.now()), 1000);
        return () => window.clearInterval(timer);
    }, []);

    function restart() {
        form.reset();
        setProof(null);
        setChallenge(null);
        setStep("email");
        setError("");
    }

    async function run(name, task) {
        if (running.current || now < retryAt) return false;
        running.current = true;
        setError("");
        setPending(name);
        try {
            await task();
            return true;
        } catch (failure) {
            if (failure.retryAfter) setRetryAt(now + failure.retryAfter * 1000 + 1000);
            setError(failure.message);
            return false;
        } finally {
            running.current = false;
            setPending("");
        }
    }

    const send = (address, resend = false) => run("send", async () => {
        const data = await sessionApi.password(resend ? "resend-otp" : "forgot", { email: address });
        const time = Date.now();
        setEmail(address);
        setChallenge({ expiresAt: time + data.expiresIn * 1000, resendAt: time + data.resendIn * 1000 });
        setStep("otp");
    });

    const verify = otp => run("verify", async () => {
        const data = await sessionApi.password("verify-otp", { email, otp });
        setProof({ token: data.token, expiresAt: Date.now() + data.expiresIn * 1000 });
        setStep("password");
    });

    const reset = event => form.handleSubmit(({ password }) => run("reset", async () => {
        await sessionApi.password("reset", { email, token: proof.token, password });
        if (typeof BroadcastChannel === "function") {
            const channel = new BroadcastChannel("identra-auth");
            channel.postMessage("changed");
            channel.close();
        }
        form.reset();
        setEmail("");
        setProof(null);
        setChallenge(null);
        setStep("done");
    }))(event);

    const retryIn = Math.max(0, Math.ceil((retryAt - now) / 1000));
    const retryLabel = retryIn ? `Try again in ${retryIn}s` : "";

    return (
        <AuthLayout step={null} legal={legal} reloadLegal={loadLegal} variant="recovery">
            {() => <>
                {step === "email" && <>
                    <header className="step-header"><h1>Reset your password</h1>
                        <p>Enter your verified email. Recovery requires access to that inbox.</p></header>
                    <form className="form-stack" onSubmit={event => {
                        event.preventDefault();
                        void send(email.trim().toLowerCase());
                    }}>
                        <Field label="Email address" id="recovery-email">
                            {attrs => <input {...attrs} type="email" autoComplete="email" value={email}
                                onChange={event => setEmail(event.target.value)} required />}
                        </Field>
                        <ErrorMessage message={error} />
                        <PrimaryButton pending={pending === "send"} disabled={Boolean(retryIn)}>{retryLabel || "Send verification code"}</PrimaryButton>
                    </form>
                </>}
                {step === "otp" && <VerificationStep email={email} expired={challenge.expiresAt <= now}
                    resendIn={Math.max(0, Math.ceil((challenge.resendAt - now) / 1000))}
                    description={<>If an eligible account matches <strong className="email-text">{email}</strong>, check its inbox for a code.</>}
                    pending={pending} error={error} retryLabel={retryLabel} verify={verify}
                    resend={() => send(email, true)} changeEmail={restart} codeHint="Enter the most recent six-digit code." />}
                {step === "password" && <>
                    <header className="step-header"><h1>Choose a new password</h1><p>Saving a new password signs out every device.</p></header>
                    {proof.expiresAt <= now
                        ? <><ErrorMessage message="Your reset session expired." /><button type="button" className="secondary-button" onClick={restart}>Start again</button></>
                        : <form className="form-stack" onSubmit={reset}>
                            <NewPasswordFields form={form} />
                            <ErrorMessage message={error} />
                            {error?.includes("expired") && <button type="button" className="text-link" onClick={restart}>Start again</button>}
                            <PrimaryButton pending={pending === "reset"} disabled={Boolean(retryIn)}>{retryLabel || "Reset password"}</PrimaryButton>
                        </form>}
                </>}
                {step === "done" && <header className="step-header"><h1>Password reset</h1>
                    <p>Sign in with your new password. Your previous sessions have ended.</p></header>}
                <p className="legal-note"><Link className="inline-link" to="/login">Return to sign in</Link></p>
            </>}
        </AuthLayout>
    );
}
