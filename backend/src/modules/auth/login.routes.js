import { Router } from "express";
import { checkCsrf, checkOrigin, requireDatabase, requireSession } from "../../middleware/session.middleware.js";
import { validate } from "../../middleware/validate.middleware.js";
import { getActiveSessions, getCurrentAccount, login, mutateSessions } from "./login.controller.js";
import { loginSchema } from "./login.validator.js";

const router = Router();

const checkLoginRequest = (req, res, next) => {
    if (req.get("x-identra-request") !== "1" || !req.is("application/json")) {
        return res.status(403).json({ success: false, message: "Invalid sign-in request" });
    }
    next();
};

router.post("/login", checkOrigin, checkLoginRequest, validate(loginSchema), requireDatabase, login);
router.get("/me", requireSession, getCurrentAccount);
router.get("/sessions", requireSession, getActiveSessions);
router.post("/logout", checkOrigin, requireSession, checkCsrf, mutateSessions("logout"));
router.post("/logout-all", checkOrigin, requireSession, checkCsrf, mutateSessions("logout_all"));
router.post("/logout-others", checkOrigin, requireSession, checkCsrf, mutateSessions("logout_others"));
router.delete("/sessions/:sessionId", checkOrigin, requireSession, checkCsrf, mutateSessions("session_revoked"));

export default router;
