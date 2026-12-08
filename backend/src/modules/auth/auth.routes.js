import { Router } from "express";
import rateLimit from "express-rate-limit";
import { register, getLegalVersions } from "./auth.controller.js";
import { registerSchema } from "./auth.validator.js";
import { validate } from "../../middleware/validate.middleware.js";
import verificationRoutes from "../verification/verification.routes.js";
import loginRoutes from "./login.routes.js";
import passwordRoutes from "../account/password.routes.js";
import { mfaAuth } from "../mfa/mfa.routes.js";
import { redisRateLimitStore } from "../../utils/request-quota.js";

const router = Router();

const registerWindow = 15 * 60 * 1000;
const registerLimit = 5;
const registerLimiter = rateLimit({
    windowMs: registerWindow,
    limit: registerLimit,
    store: redisRateLimitStore("register:ip", registerLimit, registerWindow),
    standardHeaders: true,
    legacyHeaders: false,
    message: {
        success: false,
        message: "Too many registration attempts"
    }
});

router.get("/legal", getLegalVersions);
router.use("/signup", verificationRoutes);
router.post("/register", registerLimiter, validate(registerSchema), register);
router.use(loginRoutes);
router.use(passwordRoutes);
router.use(mfaAuth);


export default router;
