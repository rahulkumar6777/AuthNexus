export const verificationTemplate = (otp) => ({
    subject: "Verify your Identra email address",
    text: `Your Identra verification code is ${otp}. It expires in 5 minutes. If you didn't request this code, you can ignore this email.`,
    html: `
        <div style="background:#f1f5f9;padding:24px;font-family:Arial,sans-serif;color:#172033">
            <div style="max-width:480px;margin:0 auto;background:#fff;padding:32px;border-radius:12px">
                <p style="color:#3155c6;font-weight:bold">Identra</p>
                <h1 style="font-size:24px">Verify your email address</h1>
                <p>Enter this code to continue creating your Identra account.</p>
                <p style="background:#edf2ff;padding:16px;text-align:center;font-size:30px;letter-spacing:8px;font-weight:bold">${otp}</p>
                <p>This code expires in 5 minutes. If you didn't request it, you can ignore this email.</p>
            </div>
        </div>`
});
