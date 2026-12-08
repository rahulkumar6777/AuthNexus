import mongoose from "mongoose";
import { sessionConfig } from "../config/session.js";
import { recordSampledEvent } from "../modules/security/security-event.service.js";
import { resolveSession, validCsrf } from "../modules/sessions/session.service.js";

export const sessionCookie = req => req.cookies[sessionConfig.cookieName];

export const signInRequired = res => res.status(401).json({ success: false, message: "Sign in required" });

export const checkOrigin = (req, res, next) => {
    if (req.get("origin") !== sessionConfig.origin) {
        return res.status(403).json({ success: false, message: "Invalid request origin" });
    }
    next();
};

export const requireDatabase = (req, res, next) => {
    if (mongoose.connection.readyState !== 1) {
        return res.set("Retry-After", "1").status(503).json({
            success: false, message: "Service temporarily unavailable"
        });
    }
    return next();
};

export const requireSession = async (req, res, next) => {
    if (mongoose.connection.readyState !== 1) return requireDatabase(req, res, next);
    const token = sessionCookie(req);
    const auth = await resolveSession(token);
    if (!auth) {
        if (token !== undefined) await recordSampledEvent("invalid_session", req.ip);
        return signInRequired(res);
    }

    res.locals.auth = auth;
    req.auth = { userId: auth.record.userId, sessionId: auth.record.sessionId, role: auth.user.role };
    next();
};

export const checkCsrf = (req, res, next) => {
    if (!res.locals.auth || !validCsrf(res.locals.auth.token, req.get("x-csrf-token"))) {
        return res.status(403).json({ success: false, message: "Invalid request verification" });
    }
    next();
};
