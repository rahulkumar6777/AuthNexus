import { authorization, complete, discover } from "../shared/oidc-client.js";
import "../shared/button.css";
import mark from "../../frontend/public/favicon.svg?url";

const status = document.getElementById("status");
const profile = document.getElementById("profile");
const signIn = document.getElementById("sign-in");
const cancelSignIn = document.getElementById("cancel-sign-in");
const signOut = document.getElementById("sign-out");
document.getElementById("mark").src = mark;

if (location.pathname === "/callback") {
    const callback = location.href;
    const state = new URL(callback).searchParams.get("state");
    history.replaceState(null, "", "/callback");
    status.textContent = "Sign-in returned to the example.";
    signIn.hidden = true;
    if (/^[A-Za-z0-9_-]{20,128}$/.test(state ?? "")) {
        const channel = new BroadcastChannel(`identra-example:${state}`);
        channel.postMessage(callback);
        channel.close();
        window.setTimeout(() => window.close(), 400);
    }
} else {
    const issuer = import.meta.env.VITE_IDENTRA_ISSUER || "http://localhost:5173";
    const clientId = import.meta.env.VITE_IDENTRA_CLIENT_ID;
    const redirect = `${location.origin}/callback`;
    let current = null;
    let attempt = null;
    if (!clientId) {
        signIn.disabled = true;
        status.textContent = "Configure VITE_IDENTRA_CLIENT_ID to start.";
    }
    signIn.addEventListener("click", async () => {
        if (attempt) return;
        const popup = window.open("about:blank", "_blank", "popup,width=540,height=720");
        if (!popup) {
            status.textContent = "Allow popups for this example.";
            return;
        }
        const item = { popup };
        attempt = item;
        signIn.disabled = true;
        cancelSignIn.hidden = false;
        status.textContent = "Opening Identra…";
        function finish() {
            if (attempt === item) attempt = null;
            signIn.disabled = false;
            cancelSignIn.hidden = true;
            item.channel?.close();
            window.clearTimeout(timeout);
        }
        async function message(event) {
            if (attempt !== item || !item.client || !item.intent || typeof event.data !== "string") return;
            let returned;
            try { returned = new URL(event.data); } catch { return; }
            if (returned.origin !== location.origin || returned.pathname !== "/callback" ||
                returned.searchParams.get("state") !== item.intent.state) return;
            finish();
            popup.close();
            signIn.disabled = true;
            try {
                current = await complete(item.client, returned, item.intent);
                status.textContent = "Signed in with Identra";
                profile.textContent = JSON.stringify(current.profile, null, 2);
                signOut.hidden = false;
            } catch {
                status.textContent = "Sign-in could not complete. Try again.";
            } finally {
                signIn.disabled = false;
            }
        }
        const timeout = window.setTimeout(() => {
            finish();
            status.textContent = "Sign-in expired. Try again.";
        }, 900000);
        item.cancel = () => {
            finish();
            popup.close();
            status.textContent = "Sign-in cancelled.";
        };
        try {
            item.client = await discover(issuer, clientId);
            item.intent = await authorization(item.client, redirect);
            if (attempt === item) {
                item.channel = new BroadcastChannel(`identra-example:${item.intent.state}`);
                item.channel.onmessage = message;
                popup.location.replace(item.intent.url);
            }
        } catch {
            popup.close();
            finish();
            status.textContent = "Identra is temporarily unavailable.";
        }
    });
    cancelSignIn.addEventListener("click", () => attempt?.cancel());
    signOut.addEventListener("click", () => {
        current = null;
        profile.textContent = "";
        status.textContent = "Signed out locally.";
        signOut.hidden = true;
    });
}
