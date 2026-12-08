import { Router } from "express";
import rateLimit from "express-rate-limit";
import { register, getLegalVersions } from "./auth.controller.js";
import { registerSchema } from "./auth.validator.js";
import { validate } from "../../middleware/validate.middleware.js";
import verificationRoutes from "../verification/verification.routes.js";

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
router.post("/register", (req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
}, registerLimiter, validate(registerSchema), register);


export default router;
