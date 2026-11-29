"use client";

import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import type { z } from "zod";
import { Button, Input } from "@/components/ui";
import { AuthFormCard } from "@/features/auth/components/auth-form-card";
import { forgotPasswordSchema } from "@/features/auth/schemas/auth-schemas";
import { authClient } from "@/lib/auth-client";

export default function ForgotPasswordPage() {
    const [sent, setSent] = useState(false);
    const [message, setMessage] = useState("");
    const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<z.infer<typeof forgotPasswordSchema>>({
        resolver: zodResolver(forgotPasswordSchema),
        defaultValues: { email: "" },
        mode: "onTouched",
    });

    async function submit({ email }: z.infer<typeof forgotPasswordSchema>) {
        setMessage("");
        try {
            const { error } = await authClient.requestPasswordReset({
                email: email.trim().toLowerCase(),
                redirectTo: "/reset-password",
            });
            if (!error) {
                setSent(true);
                return;
            }
            if (error.status === 429) {
                setMessage("Too many requests. Wait a few minutes and try again.");
                return;
            }
        } catch {
            // Present the same request error without exposing provider details.
        }
        setMessage("Unable to request a password reset right now. Please try again.");
    }

    return <AuthFormCard eyebrow="Account recovery" title="Forgot your password?"
        description="Enter the email address you use for LifeOS."
        alternatePrompt="Remember your password?" alternateLabel="Return to login" alternateHref="/login">
        {sent ? <p role="status" className="text-sm text-text-secondary">
            If an account exists for this email, we&apos;ll send you a password reset link.
        </p> : <form noValidate onSubmit={handleSubmit(submit)} aria-busy={isSubmitting} className="space-y-4">
            <Input label="Email address" type="email" autoComplete="email" maxLength={254} required
                disabled={isSubmitting} {...register("email")} error={errors.email?.message} />
            {message && <p role="alert" className="rounded-lg border border-danger/20 bg-danger-subtle p-3 text-sm text-danger">{message}</p>}
            <Button type="submit" size="lg" disabled={isSubmitting} className="w-full">
                {isSubmitting ? "Requesting…" : "Send reset link"}
            </Button>
        </form>}
    </AuthFormCard>;
}
