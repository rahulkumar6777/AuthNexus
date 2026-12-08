import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { Navigate, Route, Routes, useLocation, useNavigate } from "react-router";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import AuthLayout from "./components/AuthLayout.jsx";
import { usePageTitle } from "./components/usePageTitle.js";
import EmailStep from "./features/auth/components/EmailStep.jsx";
import VerificationStep from "./features/auth/components/VerificationStep.jsx";
import ProfileStep from "./features/auth/components/ProfileStep.jsx";
import SuccessStep from "./features/auth/components/SuccessStep.jsx";
import AccountPortal from "./features/auth/components/AccountPortal.jsx";
import PasswordRecovery from "./features/account/PasswordRecovery.jsx";
import InvitationPage from "./features/developer/InvitationPage.jsx";
import { getInvitation } from "./features/developer/invitation-state.js";
import { signupApi } from "./features/auth/services/signupApi.js";
import { emailSchema, emptyProfile, profileSchema } from "./features/auth/validators/signup.js";
import OidcInteraction from "./features/oidc/OidcInteraction.jsx";
import { oidcContinuation } from "./features/oidc/oidc-continuation.js";

const signupPath = "/signup";
const verifyPath = "/signup/verify";
const profilePath = "/signup/profile";
const successPath = "/signup/complete";
const DeveloperConsole = lazy(() => import("./features/developer/DeveloperConsole.jsx"));
const secondsUntil = (deadline, now) => Math.max(0, Math.ceil((deadline - now) / 1000));

export default function App() {
    const { pathname } = useLocation();
    if (pathname === "/forgot-password") return <PasswordRecovery />;
    if (pathname === "/invitation") return <InvitationPage />;
    if (pathname.startsWith("/oidc/interaction/")) {
        return <Routes><Route path="/oidc/interaction/:uid" element={<OidcInteraction key={pathname} />} /></Routes>;
    }
    if (pathname === "/console" || pathname.startsWith("/console/")) {
        return <Suspense fallback={<p role="status" className="account-status">Loading Developer Console…</p>}><DeveloperConsole /></Suspense>;
    }
    if (pathname === "/login" || pathname === "/account" || pathname.startsWith("/account/")) return <AccountPortal />;
    return <Signup />;
}

function Signup() {
    const { pathname, search } = useLocation();
    usePageTitle(pathname === verifyPath ? "Verify your email" : pathname === profilePath ? "Set up your account" :
        pathname === successPath ? "Account created" : "Create an account");
    const navigate = useNavigate();
    const oidc = useRef(oidcContinuation(search));
    const [challenge, setChallenge] = useState(null);
    const [proof, setProof] = useState(null);
    const [complete, setComplete] = useState("");
    const [error, setError] = useState("");
    const [pending, setPending] = useState("");
    const [retryAt, setRetryAt] = useState(0);
    const [now, setNow] = useState(Date.now);
    const [legal, setLegal] = useState({ data: null, error: "" });
    const [legalRequest, setLegalRequest] = useState(0);
    const [notice, setNotice] = useState("");
    const pendingRequest = useRef(false);
    const routeHeading = useRef(null);
    const activePath = useRef(pathname);
    const emailForm = useForm({ resolver: zodResolver(emailSchema), mode: "onTouched", defaultValues: { email: "" } });
    const profileForm = useForm({ resolver: zodResolver(profileSchema), mode: "onTouched", defaultValues: emptyProfile });
    const reloadLegal = useCallback(() => {
        setLegal({ data: null, error: "" });
        setLegalRequest(request => request + 1);
    }, []);

    useEffect(() => {
        const controller = new AbortController();

        signupApi.legal(controller.signal).then(
            data => { if (!controller.signal.aborted) setLegal({ data, error: "" }); },
            failure => { if (!controller.signal.aborted) setLegal({ data: null, error: failure.message }); }
        );

        return () => controller.abort();
    }, [legalRequest]);

    useEffect(() => {
        const interval = window.setInterval(() => setNow(Date.now()), 1000);
        return () => window.clearInterval(interval);
    }, []);

    useEffect(() => {
        activePath.current = pathname;
        if (pathname !== verifyPath) routeHeading.current?.querySelector("h1")?.focus();
    }, [pathname]);

    const isVerified = proof && proof.expiresAt > now;

    function clearPasswords() {
        profileForm.resetField("password");
        profileForm.resetField("confirmation");
    }

    function advance(path, options) {
        if (activePath.current === pathname) navigate(path, options);
    }

    function changeEmail() {
        setProof(null);
        setChallenge(null);
        setNotice("");
        setError("");
        clearPasswords();
        profileForm.resetField("termsAccepted");
        profileForm.resetField("privacyNoticeAcknowledged");
        navigate(signupPath, { replace: true });
    }

    useEffect(() => {
        if (!proof || pending) return;

        const timer = window.setTimeout(() => {
            setProof(null);
            setChallenge(null);
            setError("");
            profileForm.resetField("password");
            profileForm.resetField("confirmation");
            setNotice("Your verification session expired. Confirm your email again to continue.");
            navigate(signupPath, { replace: true });
        }, Math.max(0, proof.expiresAt - Date.now()));
        return () => window.clearTimeout(timer);
    }, [proof, pending, profileForm, navigate]);

    async function run(action, task, onError) {
        if (pendingRequest.current || retryAt > Date.now()) return false;
        pendingRequest.current = true;
        setPending(action);
        setError("");

        try {
            await task();
            return true;
        } catch (failure) {
            if (failure.retryAt) setRetryAt(failure.retryAt);
            if (!onError?.(failure)) setError(failure.message);
            return false;
        } finally {
            pendingRequest.current = false;
            setPending("");
        }
    }

    async function send(email, resend = false) {
        if (!resend && email === proof?.email && proof.expiresAt > Date.now()) {
            navigate(profilePath);
            return true;
        }
        if (!resend && email === challenge?.email && challenge.expiresAt > Date.now()) {
            navigate(verifyPath);
            return true;
        }

        return run("send", async () => {
            const sentAt = Date.now();
            await signupApi.send(email, resend);
            if (proof && proof.email !== email) {
                clearPasswords();
                profileForm.resetField("termsAccepted");
                profileForm.resetField("privacyNoticeAcknowledged");
            }
            setProof(null);
            setChallenge({ email, expiresAt: sentAt + 300_000, resendAt: Date.now() + 60_000 });
            setNotice("");
            if (!resend) advance(verifyPath);
        });
    }

    async function verify(otp) {
        if (!challenge || challenge.expiresAt <= Date.now()) return;
        return run("verify", async () => {
            const result = await signupApi.verify(challenge.email, otp);
            setProof({ email: challenge.email, token: result.signupToken, expiresAt: Date.now() + result.expiresIn * 1000 });
            setChallenge(null);
            advance(profilePath, { replace: true });
        }, failure => {
            if (failure.status !== 400) return false;
            setError("That code didn’t work. Check the latest email or request a new code. If you’ve tried several times, wait before trying again.");
            return true;
        });
    }

    async function register(data) {
        if (!proof || proof.expiresAt <= Date.now() || !legal.data) return;
        return run("register", async () => {
            const { ...profile } = data;
            delete profile.confirmation;
            const user = await signupApi.register({ ...profile, ...legal.data, email: proof.email, signupToken: proof.token });
            profileForm.reset(emptyProfile);
            emailForm.reset();
            setProof(null);
            setComplete(user.email);
            navigate(successPath, { replace: true });
        }, failure => {
            if (failure.status === 400 && failure.fields.length === 0 && /signup token/i.test(failure.message)) {
                changeEmail();
                setNotice("Your verification session ended. Confirm your email again to continue.");
                return true;
            }

            const safeFields = new Set([...Object.keys(emptyProfile), "preferences.locale", "preferences.timezone", "preferences.theme"]);
            for (const field of failure.fields) {
                if (safeFields.has(field.field)) profileForm.setError(field.field, { message: field.message });
            }
            if (failure.fields.some(field => ["termsVersion", "privacyNoticeVersion"].includes(field.field))) {
                reloadLegal();
                profileForm.resetField("termsAccepted");
                profileForm.resetField("privacyNoticeAcknowledged");
                setError("The policy versions changed. Review them and accept again.");
                return true;
            }
            return false;
        });
    }

    if (pathname === "/" || ![signupPath, verifyPath, profilePath, successPath].includes(pathname)) return <Navigate to={signupPath} replace />;
    if (complete && pathname !== successPath) return <Navigate to={successPath} replace />;
    if (pathname === verifyPath && !challenge) return <Navigate to={isVerified ? profilePath : signupPath} replace />;
    if (pathname === profilePath && !isVerified && !pending) return <Navigate to={signupPath} replace />;
    if (pathname === successPath && !complete) return <Navigate to={signupPath} replace />;

    const retryIn = secondsUntil(retryAt, now);
    const retryLabel = retryIn ? `Try again in ${retryIn}s` : "";
    const step = pathname === verifyPath ? 1 : pathname === profilePath ? 2 : pathname === successPath ? 3 : 0;

    return (
        <AuthLayout step={step} legal={legal} reloadLegal={reloadLegal}>
            {showLegal => (
                <div ref={routeHeading} className="step-content">
                    {step === 0 && <>
                        {notice && <p className="notice" role="status">{notice}</p>}
                        <EmailStep form={emailForm} onSubmit={({ email }) => send(email)} pending={Boolean(pending)}
                            error={error} retryLabel={retryLabel} showLegal={showLegal} />
                    </>}
                    {step === 1 && (
                        <VerificationStep email={challenge.email} expired={challenge.expiresAt <= now}
                            resendIn={secondsUntil(challenge.resendAt, now)} pending={pending} retryLabel={retryLabel}
                            error={error} verify={verify} resend={() => send(challenge.email, true)} changeEmail={changeEmail} />
                    )}
                    {step === 2 && proof && (
                        <ProfileStep form={profileForm} email={proof.email} legal={legal} reloadLegal={reloadLegal} showLegal={showLegal}
                            changeEmail={changeEmail} onSubmit={register} pending={Boolean(pending)} error={error} retryLabel={retryLabel} />
                    )}
                    {step === 3 && <SuccessStep email={complete} done={() => {
                        if (oidc.current) navigate(`/login?oidc=${oidc.current.uid}&fresh=1`, { replace: true });
                        else if (getInvitation()) navigate("/login", { replace: true });
                        else setComplete("");
                    }} />}
                </div>
            )}
        </AuthLayout>
    );
}
