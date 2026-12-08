import { issueSignupOtp, verifySignupOtp } from "./verification.service.js";

export const sendOtp = async (req, res) => {
    await issueSignupOtp(req.validatedBody.email);

    return res.status(202).json({
        success: true,
        message: "If a code can be sent, check your email.",
        data: {}
    });
};

export const verifyOtp = async (req, res) => {
    const { email, otp } = req.validatedBody;
    const signupToken = await verifySignupOtp(email, otp);

    if (!signupToken) {
        return res.status(400).json({
            success: false,
            message: "Invalid or expired verification code"
        });
    }

    return res.status(200).json({
        success: true,
        message: "Email verified",
        data: { signupToken, expiresIn: 900 }
    });
};
