import "server-only";

import { Resend } from "resend";

export async function sendPasswordResetEmail(to: string, url: string) {
    const apiKey = process.env.RESEND_API_KEY?.trim();
    const from = process.env.RESEND_FROM_EMAIL?.trim();
    if (!apiKey || !from || (process.env.NODE_ENV === "production" && /@resend\.dev(?:[>\s]|$)/i.test(from))) {
        console.error("[auth] Password reset email sender is not configured.");
        return;
    }

    const link = url.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    const expiry = "This link expires in one hour and can only be used once.";
    const ignore = "If you didn’t request a password reset, you can ignore this email.";

    try {
        const { error } = await new Resend(apiKey).emails.send({
            from,
            to,
            subject: "Reset your LifeOS password",
            text: `Reset your LifeOS password\n\nOpen this link to choose a new password:\n${url}\n\n${expiry}\n${ignore}`,
            html: `<!doctype html>
<html lang="en"><head><meta name="viewport" content="width=device-width, initial-scale=1"></head>
<body style="margin:0;background:#f5f5fa;color:#202135;font-family:Arial,sans-serif">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
        <tr><td align="center" style="padding:24px 12px">
            <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background:#fff;border:1px solid #e2e2ed;border-radius:16px">
                <tr><td style="padding:24px;line-height:1.5">
                    <p style="margin:0;color:#5046c8;font-weight:bold">LifeOS</p>
                    <h1 style="font-size:24px;line-height:1.25">Reset your password</h1>
                    <p>Choose a new password for your LifeOS account.</p>
                    <p><a href="${link}" style="display:inline-block;background:#5046c8;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:bold">Reset password</a></p>
                    <p>${expiry}</p><p>${ignore}</p>
                </td></tr>
            </table>
        </td></tr>
    </table>
</body></html>`,
        });
        if (error) console.error("[auth] Password reset email was rejected by the provider.");
    } catch {
        console.error("[auth] Password reset email delivery failed.");
    }
}
