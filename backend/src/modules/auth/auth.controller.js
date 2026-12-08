import { registerUser } from "./auth.service.js";
import { legalConfig } from "../../config/legal.js";


export const register = async (req, res, next) => {
    const controller = new AbortController();
    res.once("close", () => controller.abort());
    try {


        const user = await registerUser(
            req.validatedBody, controller.signal
        );
        if (controller.signal.aborted) return;
        if (!user) {
            return res.status(400).json({
                success: false,
                message: "Invalid or expired signup token"
            });
        }

        return res.status(201).json({
            success: true,
            message: "Account created successfully",
            data: user
        });

    } catch (error) {

        if (error.code === "REGISTRATION_BUSY") {
            return res.set("Retry-After", "1").status(503).json({
                success: false,
                message: "Registration temporarily unavailable"
            });
        }

        if (error.code === 11000 && error.keyPattern?.email) {
            return res.status(409).json({
                success: false,
                message: "Unable to register this account"
            });
        }

        return next(error);
    }
};

export const getLegalVersions = (req, res) => {
    return res.status(200).json({
        success: true,
        data: legalConfig
    });
};
