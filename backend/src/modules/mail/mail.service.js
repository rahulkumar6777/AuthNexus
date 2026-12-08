import nodemailer from "nodemailer";
import { mailConfig } from "../../config/mail.js";
import { env } from "../../lib/env.js";

const transporter = nodemailer.createTransport(mailConfig);

export const verifyMailConnection = () => transporter.verify();

export const sendMail = async (to, message) => {
    try {
        const result = await transporter.sendMail({
            ...message,
            from: { name: "Identra", address: env.SMTP_FROM },
            to
        });

        if (result.accepted.length > 0) return true;
    } catch {
        // SMTP errors can contain addresses, commands and provider responses.
    }

    console.warn("[MAIL] Message delivery failed");
    return false;
};
