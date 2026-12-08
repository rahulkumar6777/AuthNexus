import { Check } from "lucide-react";

export default function SuccessStep({ email, done }) {
    return (
        <section className="success-content">
            <div className="success-icon"><Check size={28} aria-hidden="true" /></div>
            <header className="step-header">
                <h1 tabIndex={-1}>Account created</h1>
                <p>Your email <strong className="email-text">{email}</strong> is verified and your Identra account is ready.</p>
            </header>
            <button className="secondary-button" type="button" onClick={done}>Done</button>
        </section>
    );
}
