import { Router } from "express";
import rateLimit from "express-rate-limit";
import { register, getLegalVersions } from "./auth.controller.js";
import { registerSchema } from "./auth.validator.js";
import { validate } from "../../middleware/validate.middleware.js";
import verificationRoutes from "../verification/verification.routes.js";
import loginRoutes from "./login.routes.js";
import passwordRoutes from "../account/password.routes.js";

const router = Router();

const registerLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 5,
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


export default router;
