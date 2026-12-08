import { sessionConfig } from "../../config/session.js";
import { sessionCookie, signInRequired } from "../../middleware/session.middleware.js";
import { serializeUser } from "../users/user.serializer.js";
import { notifySecurityEvent } from "../security/security-event.service.js";
import { csrfFor, listSessions, revokeSession, serializeSession } from "../sessions/session.service.js";
import { loginUser } from "./login.service.js";

const dataFor = auth => ({
    user: serializeUser(auth.user),
    session: serializeSession(auth.record, auth.record.sessionId),
    csrfToken: csrfFor(auth.token)
});

export const login = async (req, res) => {
    const controller = new AbortController();
    res.once("close", () => controller.abort());
    const auth = await loginUser(req.validatedBody, {
        ip: req.ip, agent: req.get("user-agent"), previousToken: sessionCookie(req), signal: controller.signal
    });
    if (controller.signal.aborted) return;

    if (auth.retryAfter) {
        return res.set("Retry-After", String(auth.retryAfter))
            .status(429).json({ success: false, message: "Too many sign-in attempts" });
    }
    if (!auth.record) return res.status(401).json({ success: false, message: "Invalid email or password" });

    const options = { ...sessionConfig.cookieOptions };
    if (auth.record.rememberMe) options.expires = auth.record.absoluteExpiresAt;
    res.cookie(sessionConfig.cookieName, auth.token, options);
    res.json({ success: true, message: "Signed in", data: dataFor(auth) });

    if (auth.unfamiliarDevice) void notifySecurityEvent(auth.user, "unfamiliar_device");
    if (auth.suspicious) void notifySecurityEvent(auth.user, "suspicious_login");
};

export const getCurrentAccount = (req, res) => {
    res.json({ success: true, message: "Current account", data: dataFor(res.locals.auth) });
};

export const getActiveSessions = async (req, res) => {
    const data = await listSessions(res.locals.auth.record);
    res.json({ success: true, message: "Active sessions", data });
};

export const mutateSessions = action => async (req, res) => {
    const id = req.params.sessionId ?? req.auth.sessionId;
    const result = await revokeSession(res.locals.auth, id, action);
    if (result?.expired) return signInRequired(res);
    if (!result) return res.status(404).json({ success: false, message: "Session not found" });

    if (result.clearCookie) res.clearCookie(sessionConfig.cookieName, sessionConfig.cookieOptions);
    res.json({ success: true, message: "Sessions updated", data: { signedOut: result.clearCookie } });
    if (action === "logout_all") void notifySecurityEvent(result.user, "logout_all");
};
