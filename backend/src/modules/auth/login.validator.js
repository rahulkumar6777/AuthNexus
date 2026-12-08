import { z } from "zod";
import { signupEmailSchema } from "../verification/verification.validator.js";

export const loginSchema = z.object({
    email: signupEmailSchema,
    password: z.string().min(1).max(256).refine(value => value.isWellFormed()),
    rememberMe: z.boolean().default(false)
}).strict();
