import { verifyMailConnection } from "./mail.service.js";

try {
    await verifyMailConnection();
    console.log("[MAIL] SMTP connection verified");
} catch {
    console.error("[MAIL] SMTP connection verification failed");
    process.exitCode = 1;
}
