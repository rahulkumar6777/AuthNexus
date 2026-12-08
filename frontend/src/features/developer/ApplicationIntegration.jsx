import { useEffect, useState } from "react";
import { Link } from "react-router";
import { ErrorMessage } from "../../components/FormControls.jsx";

const discoveryPath = "/.well-known/openid-configuration";

export default function ApplicationIntegration({ app, to, CopyValue }) {
    const [state, setState] = useState({ loading: true });
    const [retry, setRetry] = useState(0);
    useEffect(() => {
        if (app.applicationType === "machine") return;
        const controller = new AbortController();
        void fetch(discoveryPath, { signal: controller.signal, cache: "no-store" }).then(async response => {
            if (!response.ok) throw new Error("OpenID Connect discovery is unavailable. Check the issuer configuration and try again.");
            const data = await response.json();
            if (!controller.signal.aborted) setState({ data });
        }).catch(error => {
            if (!controller.signal.aborted) setState({ error: error.message });
        });
        return () => controller.abort();
    }, [app.applicationType, retry]);

    if (app.applicationType === "machine") return <section className="console-section"><header><h2>Integration</h2></header>
        <p>Machine-to-machine token issuance requires a resource-server authorization policy. Use a web, single-page, or native client for user sign-in.</p>
    </section>;

    const discovery = state.data;
    const endpoints = discovery ? [
        ["Issuer", discovery.issuer], ["Discovery URL", new URL(discoveryPath, discovery.issuer).href],
        ["Authorization endpoint", discovery.authorization_endpoint], ["Token endpoint", discovery.token_endpoint],
        ["UserInfo endpoint", discovery.userinfo_endpoint], ["JWKS URL", discovery.jwks_uri],
        ["Revocation endpoint", discovery.revocation_endpoint], ["End session endpoint", discovery.end_session_endpoint]
    ] : [];
    const confidential = app.applicationType === "web";
    const callback = app.redirectUris[0];
    const scopes = ["openid", ...["profile", "email"].filter(scope => app.allowedScopes.includes(scope))].join(" ");
    const sample = ["response_type=code", `client_id=${app.clientId}`, ...(callback ? [`redirect_uri=${callback}`] : []),
        `scope=${scopes}`, "code_challenge_method=S256", "code_challenge=<derived from this request’s verifier>",
        "state=<new random value>", "nonce=<new random value>"].join("\n");

    return <>
        <section className="console-section"><header><h2>Integration quickstart</h2></header>
            <p>Use OpenID Connect Authorization Code with PKCE S256. Start by adding a <Link className="text-link" to={`${to}/configuration`}>registered callback</Link>
                {confidential && <> and creating a <Link className="text-link" to={`${to}/credentials`}>client secret</Link></>}.</p>
            {(app.status !== "active" || !app.parentActive) && <p className="notice">This client is unavailable until the application, project, and workspace are active.</p>}
            {!callback && <p className="notice">Add a redirect URI before starting an authorization request.</p>}
            <dl className="application-values integration-values">
                <div><dt>Client ID</dt><dd><CopyValue label="client ID" value={app.clientId} /></dd></div>
                <div><dt>Token endpoint authentication</dt><dd><code>{app.tokenEndpointAuthMethod}</code></dd></div>
                <div><dt>Registered redirect URIs</dt><dd>{app.redirectUris.length ? app.redirectUris.map(uri => <code key={uri}>{uri}</code>) : "None configured"}</dd></div>
                <div><dt>Allowed scopes</dt><dd><code>{app.allowedScopes.join(" ") || "None configured"}</code></dd></div>
            </dl>
        </section>
        <section className="console-section"><header><h2>Connect your application</h2></header>
            <ol className="integration-steps">
                <li><strong>Discover the issuer.</strong> Load discovery with an OIDC library and check that the issuer matches your configuration.</li>
                <li><strong>Send the browser to authorization.</strong> Generate a fresh PKCE verifier, state and nonce for every request. Store them with the pending sign-in and URL-encode the parameters.</li>
                <li><strong>Handle the callback.</strong> Check state and exchange the code with the same redirect URI and original PKCE verifier.
                    {confidential ? " Send client_secret_basic from your server and store the secret in your server's secret manager." : " Use token endpoint authentication none."}
                    {app.applicationType === "spa" && " Register the SPA’s exact browser origin."}</li>
                <li><strong>Verify your session.</strong> Validate the ID Token signature, issuer, audience, expiry and nonce. Send the access token to UserInfo and check that its subject matches the ID Token.</li>
            </ol>
            <details className="integration-parameters"><summary>Authorization parameters for this client</summary><pre>{sample}</pre></details>
        </section>
        <section className="console-section"><header><h2>OpenID Connect endpoints</h2></header>
            {state.loading && <p role="status">Loading discovery…</p>}
            <ErrorMessage message={state.error} />
            {state.error && <button type="button" className="text-link" onClick={() => { setState({ loading: true }); setRetry(value => value + 1); }}>Retry discovery</button>}
            {endpoints.length > 0 && <dl className="application-values integration-endpoints">{endpoints.filter(([, value]) => typeof value === "string").map(([label, value]) =>
                <div key={label}><dt>{label}</dt><dd><CopyValue value={value} label={label} /></dd></div>)}</dl>}
        </section>
    </>;
}
