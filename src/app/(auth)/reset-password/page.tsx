import type { Metadata } from "next";
import { ResetPasswordForm } from "@/features/auth/components/reset-password-form";

export const metadata: Metadata = { referrer: "no-referrer" };

export default async function ResetPasswordPage({ searchParams }: {
    searchParams: Promise<{ token?: string | string[]; error?: string | string[] }>;
}) {
    const { token, error } = await searchParams;
    return <ResetPasswordForm token={!error && typeof token === "string" && token.trim() ? token : undefined} />;
}
