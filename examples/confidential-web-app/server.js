import express from "express";
import { randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { authorization, complete, discover } from "../shared/oidc-client.js";

const issuer = process.env.IDENTRA_ISSUER || "http://localhost:5173";
const appOrigin = process.env.EXAMPLE_ORIGIN || "http://localhost:4100";
const origin = new URL(appOrigin);
const { IDENTRA_CLIENT_ID: id, IDENTRA_CLIENT_SECRET: secret } = process.env;
if (!id || !secret) throw new Error("Set the confidential example's Client ID and Client Secret.");
if (origin.origin !== appOrigin || !["localhost", "127.0.0.1"].includes(origin.hostname)) {
    throw new Error("This example server is intended for local loopback use.");
}

const client = await discover(issuer, id, secret);
const redirect = `${appOrigin}/callback`;
const sessions = new Map();
const pending = new Map();
const valid = (value, store) => {
    const record = store.get(value);
    if (!record || record.expires <= Date.now()) {
        store.delete(value);
        return null;
    }
    return record;
};
const cookie = (name, value, maxAge) => `${name}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${origin.protocol === "https:" ? "; Secure" : ""}`;
const htmlEscape = value => String(value).replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
const output = (res, status, body, type = "text/html; charset=utf-8") => {
    res.writeHead(status, { "Content-Type": type });
    res.end(body);
};
const page = body => `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/button.css"><title>Identra web example</title><main><h1>Identra web example</h1>${body}</main></html>`;

const cleanup = setInterval(() => {
    for (const store of [sessions, pending]) for (const key of store.keys()) valid(key, store);
}, 60000);
cleanup.unref();

const app = express();
app.disable("x-powered-by");
app.use(async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("Content-Security-Policy", "default-src 'none'; style-src 'self'; img-src 'self'; form-action 'self'; frame-ancestors 'none'");
    if (req.headers.host !== origin.host) return output(res, 400, page("<p>Invalid request.</p>"));
    const url = new URL(req.url, appOrigin);
    const cookies = Object.fromEntries((req.headers.cookie ?? "").split(";").map(value => value.trim().split("=")));
    try {
        if (req.method === "GET" && url.pathname === "/button.css") return output(res, 200,
            await readFile(new URL("../shared/button.css", import.meta.url)), "text/css; charset=utf-8");
        if (req.method === "GET" && url.pathname === "/identra.svg") return output(res, 200,
            await readFile(new URL("../../frontend/public/favicon.svg", import.meta.url)), "image/svg+xml");
        if (req.method === "GET" && url.pathname === "/login") {
            if (pending.size >= 1000) return output(res, 503, page("<p>Try again shortly.</p>"));
            const id = randomBytes(32).toString("base64url");
            const intent = await authorization(client, redirect);
            pending.set(id, { ...intent, expires: Date.now() + 900000 });
            res.writeHead(303, { Location: intent.url.href, "Set-Cookie": cookie("identra-example-intent", id, 900) });
            return res.end();
        }
        if (req.method === "GET" && url.pathname === "/callback") {
            const intent = valid(cookies["identra-example-intent"], pending);
            if (!intent || sessions.size >= 1000) return output(res, 400, page("<p>Sign-in expired. Start again.</p><a href='/'>Back</a>"));
            pending.delete(cookies["identra-example-intent"]);
            const result = await complete(client, new URL(`${redirect}${url.search}`), intent);
            const id = randomBytes(32).toString("base64url");
            sessions.delete(cookies["identra-example-session"]);
            sessions.set(id, { ...result, expires: Date.now() + 600000 });
            res.writeHead(303, { Location: "/", "Set-Cookie": [
                cookie("identra-example-session", id, 600), cookie("identra-example-intent", "", 0)
            ] });
            return res.end();
        }
        if (req.method === "POST" && url.pathname === "/logout" && req.headers.origin === appOrigin) {
            sessions.delete(cookies["identra-example-session"]);
            res.writeHead(303, { Location: "/", "Set-Cookie": cookie("identra-example-session", "", 0) });
            return res.end();
        }
        if (req.method === "GET" && url.pathname === "/") {
            const existing = valid(cookies["identra-example-session"], sessions);
            return output(res, 200, page(existing
                ? `<p>Signed in with Identra</p><pre>${htmlEscape(JSON.stringify(existing.profile, null, 2))}</pre><form method="post" action="/logout"><button type="submit">Sign out locally</button></form>`
                : '<a href="/login" class="identra-button"><img src="/identra.svg" alt="">Sign in with Identra</a>'));
        }
        return output(res, 404, page("<p>Page not found.</p>"));
    } catch {
        return output(res, 400, page("<p>Sign-in could not complete. Return to the example and try again.</p><a href='/'>Back</a>"));
    }
});
app.listen(Number(origin.port), origin.hostname, () => console.log(`Confidential demo available at ${appOrigin}`));
